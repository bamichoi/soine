'use client';

import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { AgentSpinner } from '@/components/agent-spinner';
import { Icon } from '@/components/icon';
import {
  PORTFOLIO_ACCEPT,
  prefilterFile,
  takeRoom,
  uploadFailure,
} from '@/lib/choidolsang-portfolio';
import { replacePortfolioImage, uploadPortfolioPhoto } from '@/lib/choidolsang-portfolio-api';
import type { PortfolioPhoto, PortfolioSlot } from '@/lib/choidolsang-portfolio-types';
import {
  CARD_CLASS_NAME,
  FAINT_CLASS_NAME,
  ICON_BUTTON_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 올리기 카드 (명세 5-3). 끌어다 놓는 칸 + 대기열. 한 번에 한 장씩 차례로 보낸다(서버가 한 장씩 변환).
// 형식·30MB는 보내기 전에 화면이 거른다. 낱장이 차 있으면 바꾸기 카드가 된다.

export type UploadNotice = { tone: 'success' | 'warning' | 'error'; text: string };

type QueueStatus = 'waiting' | 'uploading' | 'failed';

type QueueItem = {
  id: number;
  file: File;
  status: QueueStatus;
  error?: string;
  retryable?: boolean;
};

type Batch = { total: number; done: number; failed: number; replace: boolean };

type Mode = 'add' | 'replace' | 'full' | 'off';

type UploadCardProps = {
  slot: PortfolioSlot;
  /** 지금 자리 사진 (낱장 바꾸기 대상·남은 칸 계산) */
  photos: PortfolioPhoto[];
  onUploaded: (photo: PortfolioPhoto) => void;
  onReplaced: (photo: PortfolioPhoto) => void;
  onNotice: (notice: UploadNotice) => void;
  /** '사진 고르기' 버튼 (사진이 0장이 되면 포커스를 받는다) */
  pickButtonRef: RefObject<HTMLButtonElement | null>;
};

let queueSequence = 0;

function getMode(slot: PortfolioSlot, photoCount: number): Mode {
  if (!slot.storageEnabled) {
    return 'off';
  }

  if (slot.kind === 'single') {
    return photoCount > 0 ? 'replace' : 'add';
  }

  return photoCount >= slot.maxCount ? 'full' : 'add';
}

function headline(mode: Mode, slot: PortfolioSlot, isDragging: boolean) {
  if (isDragging) {
    return { desktop: '놓으면 올려요', mobile: '놓으면 올려요' };
  }

  if (mode === 'off') {
    return { desktop: '지금은 사진을 올릴 수 없어요.', mobile: '지금은 사진을 올릴 수 없어요.' };
  }

  if (mode === 'full') {
    const text = `${slot.maxCount}장을 모두 채웠어요.`;
    return { desktop: text, mobile: text };
  }

  if (mode === 'replace') {
    return {
      desktop: '바꿀 사진을 끌어다 놓거나 골라 주세요.',
      mobile: '바꿀 사진을 골라 주세요.',
    };
  }

  return { desktop: '사진을 여기로 끌어다 놓거나 골라 주세요.', mobile: '사진을 골라 주세요.' };
}

function subline(mode: Mode, room: number, kind: PortfolioSlot['kind'], batch: Batch | null) {
  if (batch && batch.done + batch.failed < batch.total) {
    return `${batch.total}장 중 ${batch.done + batch.failed + 1}장째 올리는 중`;
  }

  if (mode === 'off') {
    return '잠시 후 다시 해 주세요.';
  }

  if (mode === 'full') {
    return '사진을 삭제하면 더 올릴 수 있어요.';
  }

  if (mode === 'replace') {
    return '사진 설명과 초점은 그대로 둬요.';
  }

  return kind === 'group' ? `여러 장을 고를 수 있어요 · ${room}장 더 올릴 수 있어요` : null;
}

function finishedNotice(batch: Batch): UploadNotice | null {
  if (batch.replace) {
    return batch.done > 0
      ? { text: '사진을 바꿨어요. 고객 사이트에는 1분 안에 보여요.', tone: 'success' }
      : null;
  }

  if (batch.done === 0) {
    return null;
  }

  return batch.failed > 0
    ? { text: `${batch.done}장을 올렸어요. ${batch.failed}장은 올리지 못했어요.`, tone: 'warning' }
    : { text: `${batch.done}장을 올렸어요. 고객 사이트에는 1분 안에 보여요.`, tone: 'success' };
}

function QueueRow({
  item,
  onRemove,
  onRetry,
}: {
  item: QueueItem;
  onRemove: () => void;
  onRetry: () => void;
}) {
  return (
    <li className="flex min-h-11 items-center gap-3 border-t border-[var(--line)]/40 px-2 py-2 text-sm first:border-t-0">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold" title={item.file.name}>
          {item.file.name}
        </span>
        {item.status === 'failed' ? (
          <span className="block text-[13px] text-[var(--error)]">{item.error}</span>
        ) : null}
      </span>
      {item.status === 'waiting' ? (
        <span className={`text-[13px] ${FAINT_CLASS_NAME}`}>기다리는 중</span>
      ) : null}
      {item.status === 'uploading' ? (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)]">
          <AgentSpinner />
          올리는 중
        </span>
      ) : null}
      {item.status === 'failed' ? (
        <span className="flex items-center gap-1">
          {item.retryable ? (
            <button className={SMALL_BUTTON_CLASS_NAME} onClick={onRetry} type="button">
              다시 올리기
            </button>
          ) : null}
          <button
            aria-label={`${item.file.name} 목록에서 빼기`}
            className={ICON_BUTTON_CLASS_NAME}
            onClick={onRemove}
            type="button"
          >
            <Icon className="size-4" name="x" />
          </button>
        </span>
      ) : null}
    </li>
  );
}

export function PortfolioUploadCard({
  slot,
  photos,
  onUploaded,
  onReplaced,
  onNotice,
  pickButtonRef,
}: UploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const smallId = useId();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const mode = getMode(slot, photos.length);
  const pending = queue.filter((item) => item.status !== 'failed').length;
  const room = Math.max(0, slot.maxCount - photos.length - pending);
  const isBusy = queue.some((item) => item.status === 'uploading');
  const acceptsFiles = mode === 'add' || mode === 'replace';

  // 올리는 동안 페이지를 떠나려 하면 브라우저 기본 확인 창을 띄운다(팀장 확인 4).
  useEffect(() => {
    if (pending === 0) {
      return;
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [pending]);

  // 한 장씩 차례로 보낸다.
  useEffect(() => {
    if (isBusy) {
      return;
    }

    const next = queue.find((item) => item.status === 'waiting');

    if (!next) {
      return;
    }

    setQueue((items) =>
      items.map((item) => (item.id === next.id ? { ...item, status: 'uploading' } : item)),
    );
    const target = slot.kind === 'single' ? photos[0] : undefined;
    const request = target
      ? replacePortfolioImage(target.id, next.file)
      : uploadPortfolioPhoto(slot.key, next.file);

    request
      .then((photo) => {
        setQueue((items) => items.filter((item) => item.id !== next.id));
        setBatch((current) => (current ? { ...current, done: current.done + 1 } : current));
        (target ? onReplaced : onUploaded)(photo);
      })
      .catch((error: unknown) => {
        const failure = uploadFailure(error, slot.maxCount);
        setQueue((items) =>
          items.map((item) =>
            item.id === next.id
              ? { ...item, error: failure.message, retryable: failure.retryable, status: 'failed' }
              : item,
          ),
        );
        setBatch((current) => (current ? { ...current, failed: current.failed + 1 } : current));
      });
  }, [isBusy, queue, slot, photos, onUploaded, onReplaced]);

  // 대기열이 다 끝나면 알림 줄에 결과를 한 번 보인다.
  useEffect(() => {
    if (!batch || batch.done + batch.failed < batch.total) {
      return;
    }

    const notice = finishedNotice(batch);

    if (notice) {
      onNotice(notice);
    }

    setBatch(null);
  }, [batch, onNotice]);

  function addFiles(files: File[]) {
    if (!acceptsFiles || files.length === 0) {
      return;
    }

    const chosen = mode === 'replace' ? files.slice(0, 1) : files;
    const failed: QueueItem[] = [];
    const valid: File[] = [];

    for (const file of chosen) {
      const error = prefilterFile(file);

      if (error) {
        queueSequence += 1;
        failed.push({ error, file, id: queueSequence, retryable: false, status: 'failed' });
      } else {
        valid.push(file);
      }
    }

    const { taken, dropped } =
      mode === 'replace' ? { dropped: 0, taken: valid } : takeRoom(valid, room);

    if (dropped > 0) {
      onNotice({
        text: `남은 자리가 ${room}장이라 앞의 ${room}장만 올려요.`,
        tone: 'warning',
      });
    }

    const waiting: QueueItem[] = taken.map((file) => {
      queueSequence += 1;
      return { file, id: queueSequence, status: 'waiting' };
    });

    setQueue((items) => [
      ...items.filter((item) => item.status !== 'failed'),
      ...failed,
      ...waiting,
    ]);
    setBatch((current) => ({
      done: current?.done ?? 0,
      failed: (current?.failed ?? 0) + failed.length,
      replace: mode === 'replace',
      total: (current?.total ?? 0) + failed.length + waiting.length,
    }));
  }

  function openPicker() {
    if (acceptsFiles) {
      inputRef.current?.click();
    }
  }

  const texts = headline(mode, slot, isDragging);
  const small = subline(mode, room, slot.kind, batch);
  const showButton = acceptsFiles;
  const zoneTone = isDragging
    ? 'border-[var(--brand)] bg-[var(--brand-soft)]'
    : 'border-[var(--line)] bg-[var(--background)]/50';
  const zoneCursor = acceptsFiles
    ? 'cursor-pointer hover:border-[var(--muted)]/45'
    : 'cursor-default';

  return (
    <div className={`mt-3 p-3 md:p-4 ${CARD_CLASS_NAME}`}>
      {/* 칸 전체를 눌러도 파일 창이 열린다. 키보드는 안의 진짜 버튼으로 연다. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: 끌어다 놓기 칸. 키보드는 안의 '사진 고르기' 버튼이 맡는다. */}
      <div
        className={`flex flex-col items-stretch gap-3 rounded-xl border border-dashed px-4 py-4 text-center transition md:flex-row md:items-center md:gap-4 md:px-5 md:py-5 md:text-left ${zoneTone} ${zoneCursor}`}
        onClick={openPicker}
        onDragLeave={() => setIsDragging(false)}
        onDragOver={(event) => {
          if (!acceptsFiles || !event.dataTransfer.types.includes('Files')) {
            return;
          }

          event.preventDefault();
          setIsDragging(true);
        }}
        onDrop={(event) => {
          if (!acceptsFiles) {
            return;
          }

          event.preventDefault();
          setIsDragging(false);
          addFiles([...event.dataTransfer.files]);
        }}
      >
        <Icon className="hidden size-6 shrink-0 text-[var(--muted)]/70 md:block" name="photo" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">
            <span className="hidden md:inline">{texts.desktop}</span>
            <span className="md:hidden">{texts.mobile}</span>
          </p>
          <p aria-live="polite" className="text-[13px] text-[var(--muted)]" id={smallId}>
            {small}
          </p>
        </div>
        {showButton ? (
          <button
            aria-describedby={small ? smallId : undefined}
            className={`w-full md:w-auto ${mode === 'replace' ? SECONDARY_BUTTON_CLASS_NAME : PRIMARY_BUTTON_CLASS_NAME}`}
            onClick={(event) => {
              event.stopPropagation();
              openPicker();
            }}
            ref={pickButtonRef}
            type="button"
          >
            {mode === 'replace' ? null : <Icon className="size-4" name="plus" />}
            {mode === 'replace' ? '사진 바꾸기' : '사진 고르기'}
          </button>
        ) : null}
        <input
          accept={PORTFOLIO_ACCEPT}
          hidden
          multiple={slot.kind === 'group'}
          onChange={(event) => {
            addFiles([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
          ref={inputRef}
          type="file"
        />
      </div>
      {queue.length > 0 ? (
        <ul aria-label="올리는 사진" className="mt-1">
          {queue.map((item) => (
            <QueueRow
              item={item}
              key={item.id}
              onRemove={() => setQueue((items) => items.filter((entry) => entry.id !== item.id))}
              onRetry={() => {
                setQueue((items) =>
                  items.map((entry) =>
                    entry.id === item.id
                      ? { ...entry, error: undefined, status: 'waiting' }
                      : entry,
                  ),
                );
                setBatch((current) => ({
                  done: current?.done ?? 0,
                  failed: current?.failed ?? 0,
                  replace: slot.kind === 'single',
                  total: (current?.total ?? 0) + 1,
                }));
              }}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
