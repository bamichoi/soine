'use client';

import Link from 'next/link';
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { BackToListLink } from '@/components/back-to-list-link';
import { UnlistedSlotName } from '@/components/choidolsang-portfolio-list';
import { PortfolioPhotoDialog } from '@/components/choidolsang-portfolio-photo-dialog';
import { PortfolioThumbBox } from '@/components/choidolsang-portfolio-thumb';
import { PortfolioUploadCard, type UploadNotice } from '@/components/choidolsang-portfolio-upload';
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog';
import { InfoGroup, InfoItem, InfoSheet } from '@/components/detail-parts';
import { Icon } from '@/components/icon';
import { ErrorNotice, GroupHead, HeadMeta, Notice, PageHead } from '@/components/page-parts';
import { AdminApiError } from '@/lib/admin-auth-api';
import {
  imageMetaText,
  moveItem,
  PORTFOLIO_GROUP_TITLES,
  PORTFOLIO_MESSAGES,
  rowRatio,
  slotCountText,
  warningTag,
  warningText,
} from '@/lib/choidolsang-portfolio';
import {
  deletePortfolioPhoto,
  getPortfolioSlot,
  reorderPortfolioPhotos,
} from '@/lib/choidolsang-portfolio-api';
import type { PortfolioPhoto, PortfolioSlot } from '@/lib/choidolsang-portfolio-types';
import {
  CARD_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  ICON_BUTTON_CLASS_NAME,
  REASON_TAG_CLASS_NAME,
  ROW_ACTION_BUTTON_CLASS_NAME,
  ROW_ACTION_ICON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TAG_CLASS_NAME,
} from '@/lib/ui';

// 포트폴리오 자리 화면 (명세 5절). 안내 카드 → 올리기 카드 → 알림 줄 → 사진 목록.

type LoadState =
  | { kind: 'loading' }
  | { kind: 'not-found' }
  | { kind: 'error' }
  | { kind: 'loaded'; slot: PortfolioSlot };

const OUTPUT_TONE_CLASS_NAMES = {
  success: 'bg-[var(--success-soft)] text-[var(--success)]',
  warning: 'bg-[var(--warning-soft)] text-[var(--warning)]',
};

function NoticeLine({ notice }: { notice: UploadNotice | null }) {
  if (!notice) {
    return null;
  }

  if (notice.tone === 'error') {
    return (
      <p className={`mt-3 ${ERROR_BOX_CLASS_NAME}`} role="alert">
        {notice.text}
      </p>
    );
  }

  return (
    <output
      className={`mt-3 block rounded-xl px-4 py-3 text-sm ${OUTPUT_TONE_CLASS_NAMES[notice.tone]}`}
    >
      {notice.text}
    </output>
  );
}

function GuideCard({ slot }: { slot: PortfolioSlot }) {
  const guide = slot.guide;

  if (!guide) {
    return null;
  }

  return (
    <InfoSheet label="사진 안내">
      <InfoGroup title="이 자리">
        <InfoItem className="col-span-2" label="보이는 곳">
          {guide.whereShown}
        </InfoItem>
        <InfoItem className="col-span-2" label="화면 비율">
          {guide.ratioText}
        </InfoItem>
      </InfoGroup>
      <InfoGroup title="올릴 사진">
        <InfoItem label="권장 크기">
          {guide.recommendedText.map((text) => (
            <span className="block tabular-nums" key={text}>
              {text}
            </span>
          ))}
        </InfoItem>
        <InfoItem label="최소 크기" sub="작아도 올릴 수 있지만 흐려 보여요">
          <span className="tabular-nums">{guide.minimumText.join(' · ')}</span>
        </InfoItem>
        <InfoItem label="받는 형식">{slot.upload.formatsText}</InfoItem>
        <InfoItem label="한 장 크기">{slot.upload.maxText}</InfoItem>
      </InfoGroup>
      <p className="border-t border-[var(--line)]/60 py-3.5 text-[13px] text-[var(--muted)]">
        올리면 화면에 맞는 크기로 자동으로 줄여요. 원본 파일은 고객에게 보이지 않아요.
      </p>
    </InfoSheet>
  );
}

function photoTitle(slot: PortfolioSlot, photo: PortfolioPhoto) {
  if (!slot.hasAlt && slot.listed) {
    return <span className="truncate">공유 미리보기 사진</span>;
  }

  return photo.alt ? (
    <span className="truncate">{photo.alt}</span>
  ) : (
    <span className={`truncate font-medium ${FAINT_CLASS_NAME}`}>
      설명 없음 · 기본 문구로 읽어요
    </span>
  );
}

function PhotoTags({ slot, photo }: { slot: PortfolioSlot; photo: PortfolioPhoto }) {
  const isHome = slot.mobile !== null;
  const isConceptPhotos = slot.group === 'concept' && slot.kind === 'group';
  const tags = [
    ...(isHome && photo.position === 1 ? ['첫 화면'] : []),
    ...(isConceptPhotos && photo.position === 1 ? ['큰 칸'] : []),
    ...(photo.mobileImage ? ['모바일 사진 있음'] : []),
  ];

  if (tags.length === 0 && photo.warnings.length === 0) {
    return null;
  }

  return (
    <span className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <span className={TAG_CLASS_NAME} key={tag}>
          {tag}
        </span>
      ))}
      {photo.warnings.map((warning) => (
        <span
          className={REASON_TAG_CLASS_NAME}
          key={warning}
          title={warningText(warning, photo.recommended)}
        >
          {warningTag(warning)}
        </span>
      ))}
    </span>
  );
}

type RowControls = {
  isLocked: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (direction: -1 | 1) => void;
  onEdit: () => void;
  onDelete: () => void;
  registerButton: (name: 'up' | 'down' | 'edit', element: HTMLButtonElement | null) => void;
};

function PhotoActions({
  slot,
  photo,
  controls,
}: {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  controls: RowControls;
}) {
  if (!slot.listed) {
    return (
      <button
        className={SMALL_BUTTON_CLASS_NAME}
        onClick={controls.onDelete}
        ref={(element) => controls.registerButton('edit', element)}
        type="button"
      >
        삭제
      </button>
    );
  }

  return (
    <>
      {slot.kind === 'group' ? (
        <>
          <button
            aria-label={`${photo.position}번째 사진 앞으로`}
            className={ICON_BUTTON_CLASS_NAME}
            aria-disabled={controls.isLocked || undefined}
            disabled={controls.isFirst}
            onClick={() => controls.onMove(-1)}
            ref={(element) => controls.registerButton('up', element)}
            type="button"
          >
            <Icon className="size-4" name="arrow-up" />
          </button>
          <button
            aria-label={`${photo.position}번째 사진 뒤로`}
            className={ICON_BUTTON_CLASS_NAME}
            aria-disabled={controls.isLocked || undefined}
            disabled={controls.isLast}
            onClick={() => controls.onMove(1)}
            ref={(element) => controls.registerButton('down', element)}
            type="button"
          >
            <Icon className="size-4" name="arrow-down" />
          </button>
        </>
      ) : null}
      <button
        className={`ml-auto md:ml-1 ${ROW_ACTION_BUTTON_CLASS_NAME}`}
        onClick={controls.onEdit}
        ref={(element) => controls.registerButton('edit', element)}
        type="button"
      >
        편집
        <Icon className={ROW_ACTION_ICON_CLASS_NAME} name="chevron-right" />
      </button>
    </>
  );
}

type DragHandlers = {
  isDragging: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  onDragStart: (event: DragEvent<HTMLSpanElement>) => void;
  onDragOver: (event: DragEvent<HTMLLIElement>) => void;
  onDrop: (event: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
};

function PhotoRow({
  slot,
  photo,
  isMoved,
  controls,
  drag,
}: {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  isMoved: boolean;
  controls: RowControls;
  drag: DragHandlers | null;
}) {
  const isGroup = slot.kind === 'group' && slot.listed;
  const ratio = rowRatio(slot.frames, photo.position, slot.previewRatio);
  const desktopGrid = isGroup
    ? 'md:grid-cols-[16px_20px_128px_minmax(0,1fr)_auto]'
    : 'md:grid-cols-[128px_minmax(0,1fr)_auto]';

  return (
    <li
      className={`relative grid min-h-24 grid-cols-[100px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl border-b border-[var(--line)]/40 px-2.5 py-3 transition-colors duration-700 last:border-b-0 motion-reduce:transition-none md:gap-4 md:px-3.5 ${desktopGrid} ${isMoved ? 'bg-[var(--brand-soft)]' : ''} ${drag?.isDragging ? 'opacity-50' : ''}`}
      onDragOver={drag?.onDragOver}
      onDrop={drag?.onDrop}
    >
      {drag?.dropBefore ? (
        <span className="absolute inset-x-3 -top-px h-0.5 rounded-full bg-[var(--brand)]" />
      ) : null}
      {isGroup ? (
        <>
          <span
            aria-hidden="true"
            className={`hidden md:block ${controls.isLocked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
            draggable={!controls.isLocked}
            onDragEnd={drag?.onDragEnd}
            onDragStart={drag?.onDragStart}
          >
            <Icon className="size-4 text-[var(--muted)]/50" name="grip-vertical" />
          </span>
          <span
            className={`hidden text-right text-[13px] font-semibold tabular-nums md:block ${FAINT_CLASS_NAME}`}
          >
            {photo.position}
          </span>
        </>
      ) : null}
      <span className="row-span-2 self-start md:row-span-1 md:self-center">
        <PortfolioThumbBox
          cover={{ focalX: photo.focalX, focalY: photo.focalY, url: photo.image.thumb }}
          ratio={ratio}
        />
      </span>
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
          {isGroup ? (
            <span className={`shrink-0 tabular-nums md:hidden ${FAINT_CLASS_NAME}`}>
              {photo.position} ·
            </span>
          ) : null}
          {photoTitle(slot, photo)}
          <span className="hidden md:inline-flex">
            <PhotoTags photo={photo} slot={slot} />
          </span>
        </p>
        <span className="mt-1 flex md:hidden">
          <PhotoTags photo={photo} slot={slot} />
        </span>
        <p className="mt-0.5 truncate text-[13px] text-[var(--muted)] tabular-nums">
          {imageMetaText(photo.image)}
        </p>
      </div>
      <div className="col-start-2 flex items-center gap-1 md:col-start-auto">
        <PhotoActions controls={controls} photo={photo} slot={slot} />
      </div>
      {drag?.dropAfter ? (
        <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-[var(--brand)]" />
      ) : null}
    </li>
  );
}

type DragState = { fromId: string; overIndex: number } | null;

function SlotHeader({ slot, count }: { slot: PortfolioSlot; count: number }) {
  const meta = slot.listed && slot.group ? PORTFOLIO_GROUP_TITLES[slot.group] : '목록에 없는 자리';
  const title = slot.unlistedName ? <UnlistedSlotName name={slot.unlistedName} /> : slot.name;

  // 문서 제목 = 자리 이름 (명세 8절). 서버 메타데이터는 로그인 쿠키 없이 자리 이름을 알 수 없다.
  useEffect(() => {
    const previous = document.title;
    document.title = slot.name;
    return () => {
      document.title = previous;
    };
  }, [slot.name]);

  return (
    <>
      <div className="mb-2 md:hidden">
        <BackToListLink href="/choidolsang/portfolio" keepQuery={false} label="홈페이지" />
      </div>
      <h1 className="sr-only">{slot.name}</h1>
      <PageHead
        count={slot.listed && slot.kind === 'group' ? slotCountText(count, slot.maxCount) : null}
        meta={<HeadMeta>{meta}</HeadMeta>}
        title={title}
      />
    </>
  );
}

function LoadedSlot({ initial }: { initial: PortfolioSlot }) {
  const [slot, setSlot] = useState(initial);
  const [notice, setNotice] = useState<UploadNotice | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isOrderSaving, setIsOrderSaving] = useState(false);
  const [movedId, setMovedId] = useState<string | null>(null);
  const [liveText, setLiveText] = useState('');
  const [drag, setDrag] = useState<DragState>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pickButtonRef = useRef<HTMLButtonElement | null>(null);
  const pendingFocus = useRef<{ id: string; name: 'up' | 'down' | 'edit' } | null>(null);
  const photos = slot.photos;
  const editing = photos.find((photo) => photo.id === editingId) ?? null;

  const setPhotos = useCallback((update: (photos: PortfolioPhoto[]) => PortfolioPhoto[]) => {
    setSlot((current) => ({
      ...current,
      photos: update(current.photos).map((photo, index) => ({ ...photo, position: index + 1 })),
    }));
  }, []);

  const replacePhoto = useCallback(
    (next: PortfolioPhoto) =>
      setPhotos((items) => items.map((photo) => (photo.id === next.id ? next : photo))),
    [setPhotos],
  );

  const onUploaded = useCallback(
    (photo: PortfolioPhoto) => setPhotos((items) => [...items, photo]),
    [setPhotos],
  );

  // 옮긴 줄 강조는 1.2초 뒤 꺼진다.
  useEffect(() => {
    if (!movedId) {
      return;
    }

    const timer = window.setTimeout(() => setMovedId(null), 1200);
    return () => window.clearTimeout(timer);
  }, [movedId]);

  // 순서를 옮긴 뒤·삭제 뒤 포커스를 옮긴다.
  useEffect(() => {
    const target = pendingFocus.current;

    if (!target) {
      return;
    }

    pendingFocus.current = null;
    const opposite = target.name === 'up' ? 'down' : 'up';
    const button = buttons.current.get(`${target.id}:${target.name}`);
    const fallback = buttons.current.get(`${target.id}:${opposite}`);

    if (target.name !== 'edit' && button?.disabled) {
      fallback?.focus();
    } else if (button) {
      button.focus();
    } else {
      pickButtonRef.current?.focus();
    }
  });

  async function saveOrder(next: PortfolioPhoto[], previous: PortfolioPhoto[]) {
    setIsOrderSaving(true);

    try {
      const saved = await reorderPortfolioPhotos(
        slot.key,
        next.map((photo) => photo.id),
      );
      setSlot(saved);
    } catch {
      setSlot((current) => ({ ...current, photos: previous }));
      setNotice({ text: PORTFOLIO_MESSAGES.orderFailed, tone: 'error' });
    } finally {
      setIsOrderSaving(false);
    }
  }

  function move(from: number, to: number, focusName?: 'up' | 'down') {
    if (isOrderSaving) {
      return;
    }

    const previous = photos;
    const next = moveItem(previous, from, to);

    if (next === previous) {
      return;
    }

    const moved = previous[from];
    setPhotos(() => next);
    setMovedId(moved.id);
    setLiveText(`${to + 1}번째로 옮겼어요.`);

    if (focusName) {
      pendingFocus.current = { id: moved.id, name: focusName };
    }

    void saveOrder(
      next.map((photo, index) => ({ ...photo, position: index + 1 })),
      previous,
    );
  }

  function dragHandlers(index: number, photo: PortfolioPhoto): DragHandlers | null {
    if (slot.kind !== 'group' || !slot.listed) {
      return null;
    }

    const fromIndex = drag ? photos.findIndex((item) => item.id === drag.fromId) : -1;
    const showLine =
      drag !== null && drag.overIndex !== fromIndex && drag.overIndex !== fromIndex + 1;

    return {
      dropAfter: showLine && index === photos.length - 1 && drag?.overIndex === photos.length,
      dropBefore: showLine && drag?.overIndex === index,
      isDragging: drag?.fromId === photo.id,
      onDragEnd: () => setDrag(null),
      onDragOver: (event) => {
        if (!drag) {
          return;
        }

        event.preventDefault();
        const rect = event.currentTarget.getBoundingClientRect();
        const overIndex = event.clientY < rect.top + rect.height / 2 ? index : index + 1;

        if (overIndex !== drag.overIndex) {
          setDrag({ ...drag, overIndex });
        }
      },
      onDragStart: (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', photo.id);
        setDrag({ fromId: photo.id, overIndex: index });
      },
      onDrop: (event) => {
        event.preventDefault();

        if (drag) {
          const target = drag.overIndex > fromIndex ? drag.overIndex - 1 : drag.overIndex;
          move(fromIndex, target);
        }

        setDrag(null);
      },
    };
  }

  function afterDelete(photoId: string) {
    const index = photos.findIndex((photo) => photo.id === photoId);
    const neighbor = photos[index + 1] ?? photos[index - 1] ?? null;
    setEditingId(null);
    setDeletingId(null);
    setPhotos((items) => items.filter((photo) => photo.id !== photoId));
    setNotice({ text: '사진을 삭제했어요.', tone: 'success' });
    pendingFocus.current = neighbor ? { id: neighbor.id, name: 'edit' } : { id: '', name: 'edit' };
  }

  const deleting = photos.find((photo) => photo.id === deletingId) ?? null;

  return (
    <>
      <SlotHeader count={photos.length} slot={slot} />
      {slot.listed ? (
        <>
          <GuideCard slot={slot} />
          <PortfolioUploadCard
            onNotice={setNotice}
            onReplaced={replacePhoto}
            onUploaded={onUploaded}
            photos={photos}
            pickButtonRef={pickButtonRef}
            slot={slot}
          />
          <NoticeLine notice={notice} />
        </>
      ) : (
        <>
          <output
            className={`block rounded-xl px-4 py-3 text-sm ${OUTPUT_TONE_CLASS_NAMES.warning}`}
          >
            이 자리는 고객 사이트에 보이지 않아요. 사진 삭제만 할 수 있어요.
          </output>
          <NoticeLine notice={notice} />
        </>
      )}
      <GroupHead title="사진" />
      <ul aria-label={`${slot.name} 사진 목록`} className={`px-2 ${CARD_CLASS_NAME}`}>
        {photos.length === 0 ? (
          <li className="px-6 py-10 text-center text-sm text-[var(--muted)]">
            아직 사진이 없어요. 위에서 올려 주세요.
          </li>
        ) : null}
        {photos.map((photo, index) => (
          <PhotoRow
            controls={{
              isFirst: index === 0,
              isLast: index === photos.length - 1,
              isLocked: isOrderSaving,
              onDelete: () => setDeletingId(photo.id),
              onEdit: () => setEditingId(photo.id),
              onMove: (direction) => move(index, index + direction, direction < 0 ? 'up' : 'down'),
              registerButton: (name, element) => {
                const key = `${photo.id}:${name}`;

                if (element) {
                  buttons.current.set(key, element);
                } else {
                  buttons.current.delete(key);
                }
              },
            }}
            drag={dragHandlers(index, photo)}
            isMoved={movedId === photo.id}
            key={photo.id}
            photo={photo}
            slot={slot}
          />
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {liveText}
      </p>
      {editing && slot.listed ? (
        <PortfolioPhotoDialog
          onClose={() => setEditingId(null)}
          onDeleted={afterDelete}
          onPhotoChange={replacePhoto}
          onSaved={(saved) => {
            replacePhoto(saved);
            setEditingId(null);
            setNotice({ text: PORTFOLIO_MESSAGES.saved, tone: 'success' });
          }}
          photo={editing}
          slot={slot}
        />
      ) : null}
      <DeleteConfirmDialog
        isOpen={deleting !== null}
        message="이 사진을 삭제할까요? 고객 사이트에서 1분 안에 사라지고 되살릴 수 없어요."
        notFoundMessage="이미 삭제된 사진이에요."
        onClose={() => setDeletingId(null)}
        onConfirm={async () => {
          if (deleting) {
            await deletePortfolioPhoto(deleting.id);
            afterDelete(deleting.id);
          }
        }}
        title="사진 삭제"
      />
    </>
  );
}

export function ChoidolsangPortfolioSlot({ slotKey }: { slotKey: string }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    getPortfolioSlot(slotKey)
      .then((slot) => setState({ kind: 'loaded', slot }))
      .catch((error: unknown) =>
        setState(
          error instanceof AdminApiError && error.status === 404
            ? { kind: 'not-found' }
            : { kind: 'error' },
        ),
      );
  }, [slotKey]);

  useEffect(() => {
    load();
  }, [load]);

  if (state.kind === 'loading') {
    return <Notice text="불러오고 있습니다." />;
  }

  if (state.kind === 'not-found') {
    return (
      <div className="flex flex-col items-start gap-3">
        <h1 className="sr-only">홈페이지</h1>
        <div className="w-full">
          <ErrorNotice text="이 사진 자리를 찾을 수 없어요." />
        </div>
        <Link className={SMALL_BUTTON_CLASS_NAME} href="/choidolsang/portfolio">
          홈페이지로
        </Link>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <>
        <h1 className="sr-only">홈페이지</h1>
        <ErrorNotice onRetry={load} text="사진 자리를 불러오지 못했어요." />
      </>
    );
  }

  return <LoadedSlot initial={state.slot} key={state.slot.key} />;
}
