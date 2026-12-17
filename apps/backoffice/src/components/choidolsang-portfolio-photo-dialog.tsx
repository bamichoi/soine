'use client';

import { type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { AgentSpinner } from '@/components/agent-spinner';
import { DeleteConfirmDialog } from '@/components/delete-confirm-dialog';
import { Icon } from '@/components/icon';
import { Modal } from '@/components/modal';
import {
  type Focal,
  focalCss,
  focalFromKey,
  focalFromPoint,
  framesForPosition,
  imageMetaText,
  PORTFOLIO_ACCEPT,
  PORTFOLIO_MESSAGES,
  prefilterFile,
  ratioCss,
  uploadFailure,
  warningText,
} from '@/lib/choidolsang-portfolio';
import {
  deletePortfolioMobileImage,
  deletePortfolioPhoto,
  putPortfolioMobileImage,
  replacePortfolioImage,
  updatePortfolioPhoto,
} from '@/lib/choidolsang-portfolio-api';
import type {
  PortfolioFrame,
  PortfolioImage,
  PortfolioPhoto,
  PortfolioSlot,
  PortfolioWarning,
} from '@/lib/choidolsang-portfolio-types';
import {
  DANGER_BUTTON_CLASS_NAME,
  ERROR_BOX_CLASS_NAME,
  FAINT_CLASS_NAME,
  FORM_SECTION_TITLE_CLASS_NAME,
  INPUT_CLASS_NAME,
  PRIMARY_BUTTON_CLASS_NAME,
  SECONDARY_BUTTON_CLASS_NAME,
  SMALL_BUTTON_CLASS_NAME,
  TAG_CLASS_NAME,
  TEXT_BUTTON_CLASS_NAME,
} from '@/lib/ui';

// 사진 편집 창 (명세 5-5). 초점·사진 설명은 저장 버튼으로, 사진 바꾸기·모바일 사진은 바로 저장된다.
// 초점 점은 사진 위 표시라 테마와 상관없이 흰 테두리를 쓴다(명세 13, 예외).

type PhotoDialogProps = {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  onClose: () => void;
  /** 바로 저장된 바꾸기·모바일 사진 결과 */
  onPhotoChange: (photo: PortfolioPhoto) => void;
  /** 저장 버튼 결과 (창을 닫고 알림 줄) */
  onSaved: (photo: PortfolioPhoto) => void;
  onDeleted: (photoId: string) => void;
};

/** 고르기 칸에 쓸 변환본: 1440 이상 첫 단계, 없으면 가장 큰 것 */
function pickerSrc(image: PortfolioImage): string {
  return image.srcSet.find((item) => item.w >= 1440)?.url ?? image.src;
}

function previewSrc(image: PortfolioImage): string {
  return image.srcSet.find((item) => item.w >= 960)?.url ?? image.src;
}

function WarningBox({
  warnings,
  recommended,
}: {
  warnings: PortfolioWarning[];
  recommended: string | null;
}) {
  if (warnings.length === 0) {
    return null;
  }

  return (
    <div className="mt-2 rounded-xl bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]">
      {warnings.map((warning) => (
        <p key={warning}>{warningText(warning, recommended)}</p>
      ))}
    </div>
  );
}

function PreviewFrame({
  frame,
  image,
  label,
  focal,
}: {
  frame: PortfolioFrame;
  image: PortfolioImage;
  label: string;
  focal: Focal;
}) {
  // 틀 폭 최대 280, 높이 최대 180(모바일 140). 세로 틀은 높이 기준.
  const isWide = frame.ratio.w / frame.ratio.h >= 280 / 180;

  return (
    <div>
      {/* biome-ignore lint/performance/noImgElement: 백엔드가 이미 줄인 변환본을 그대로 보인다. */}
      <img
        alt=""
        className={`rounded-lg bg-[var(--background)] object-cover ${isWide ? 'w-full max-w-[280px]' : 'h-[140px] w-auto md:h-[180px]'}`}
        src={previewSrc(image)}
        style={{ aspectRatio: ratioCss(frame.ratio), objectPosition: focalCss(focal.x, focal.y) }}
      />
      <p className="mt-1 text-xs font-semibold text-[var(--muted)]">{label}</p>
    </div>
  );
}

function FocalSection({
  slot,
  photo,
  focal,
  onChange,
}: {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  focal: Focal;
  onChange: (focal: Focal) => void;
}) {
  const positionId = useId();
  const frames = framesForPosition(slot.frames, photo.position);

  function handleClick(event: MouseEvent<HTMLImageElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    onChange(
      focalFromPoint(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height),
    );
  }

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>초점</h3>
        <button
          className={TEXT_BUTTON_CLASS_NAME}
          disabled={focal.x === 50 && focal.y === 50}
          onClick={() => onChange({ x: 50, y: 50 })}
          type="button"
        >
          가운데로
        </button>
      </div>
      <div className="mt-3 grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <div className="grid place-items-center rounded-xl bg-[var(--background)]">
            {/* 사진에 꼭 맞는 틀이라 누른 자리 = 사진 안 위치. 명세 5-5: role=group + tabIndex 0, 화살표 키로 옮긴다. */}
            {/* biome-ignore lint/a11y/useSemanticElements: 2차원 초점 고르기 칸. 맞는 기본 요소가 없어 명세대로 group으로 둔다. */}
            <div
              aria-describedby={positionId}
              aria-label="초점 고르기. 화살표 키로 옮겨요"
              className="relative inline-block cursor-crosshair rounded-xl outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
              data-autofocus
              onKeyDown={(event) => {
                const next = focalFromKey(event.key, event.shiftKey, focal);

                if (next) {
                  event.preventDefault();
                  onChange(next);
                }
              }}
              role="group"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: 명세 5-5 초점 칸은 키보드로 고른다.
              tabIndex={0}
            >
              {/* biome-ignore lint/performance/noImgElement lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: 이미 줄인 변환본을 그대로 보인다. 키보드는 바깥 칸(화살표 키)이 맡는다. */}
              <img
                alt=""
                className="block max-h-[45dvh] max-w-full rounded-xl object-contain select-none md:max-h-[400px]"
                draggable={false}
                onClick={handleClick}
                src={pickerSrc(photo.image)}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--brand)] shadow-(--shadow-pop)"
                style={{ left: `${focal.x}%`, top: `${focal.y}%` }}
              />
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-1 text-[13px] md:flex-row md:justify-between md:gap-3">
            {slot.guide?.focalHint ? (
              <span className="text-[var(--muted)]">{slot.guide.focalHint}</span>
            ) : (
              <span />
            )}
            <span
              aria-live="polite"
              className={`shrink-0 tabular-nums ${FAINT_CLASS_NAME}`}
              id={positionId}
            >
              가로 {focal.x}% · 세로 {focal.y}%
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 content-start gap-3 md:grid-cols-1">
          {frames.map((frame) => {
            const useMobile = frame.usesMobileImage && photo.mobileImage;
            return (
              <PreviewFrame
                focal={focal}
                frame={frame}
                image={useMobile ? (photo.mobileImage as PortfolioImage) : photo.image}
                key={frame.label}
                label={useMobile ? `${frame.label} · 모바일 사진` : frame.label}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

function AltSection({
  slot,
  value,
  onChange,
}: {
  slot: PortfolioSlot;
  value: string;
  onChange: (value: string) => void;
}) {
  const inputId = useId();
  const defaultAlt = slot.defaultAlt ?? '';

  return (
    <section>
      <label className={`block ${FORM_SECTION_TITLE_CLASS_NAME}`} htmlFor={inputId}>
        사진 설명
      </label>
      <div className="mt-3">
        <input
          className={INPUT_CLASS_NAME}
          id={inputId}
          maxLength={80}
          onChange={(event) => onChange(event.target.value)}
          placeholder={defaultAlt}
          value={value}
        />
        <p className="mt-1.5 flex justify-between gap-3 text-xs">
          <span className="text-[var(--muted)]">
            보이지 않는 분께 읽어 주는 글이에요. 비우면 '{defaultAlt}'로 읽어요.
          </span>
          <span className={`shrink-0 tabular-nums ${FAINT_CLASS_NAME}`}>{value.length} / 80</span>
        </p>
      </div>
    </section>
  );
}

type FileJob =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'error'; text: string }
  | { kind: 'done' };

/** 파일 고르기 → 형식·크기 거르기 → 보내기. 결과를 job 상태로 */
function useFileJob(maxCount: number) {
  const [job, setJob] = useState<FileJob>({ kind: 'idle' });

  async function run(file: File, send: (file: File) => Promise<void>) {
    const error = prefilterFile(file);

    if (error) {
      setJob({ kind: 'error', text: error });
      return;
    }

    setJob({ kind: 'busy' });

    try {
      await send(file);
      setJob({ kind: 'done' });
    } catch (failure) {
      setJob({ kind: 'error', text: uploadFailure(failure, maxCount).message });
    }
  }

  return { job, run };
}

function FilePickButton({
  label,
  disabled,
  onPick,
  withPlus = false,
}: {
  label: string;
  disabled: boolean;
  onPick: (file: File) => void;
  withPlus?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        className={SMALL_BUTTON_CLASS_NAME}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        type="button"
      >
        {withPlus ? <Icon className="size-3.5" name="plus" /> : null}
        {label}
      </button>
      <input
        accept={PORTFOLIO_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';

          if (file) {
            onPick(file);
          }
        }}
        ref={inputRef}
        type="file"
      />
    </>
  );
}

function JobStatus({ job, doneText }: { job: FileJob; doneText: string }) {
  if (job.kind === 'busy') {
    return (
      <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)]">
        <AgentSpinner />
        바꾸는 중
      </p>
    );
  }

  if (job.kind === 'error') {
    return (
      <p className={`mt-2 ${ERROR_BOX_CLASS_NAME}`} role="alert">
        {job.text}
      </p>
    );
  }

  return job.kind === 'done' ? (
    <p className="mt-2 text-[13px] text-[var(--success)]">{doneText}</p>
  ) : null;
}

function FileSection({
  slot,
  photo,
  onPhotoChange,
}: {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  onPhotoChange: (photo: PortfolioPhoto) => void;
}) {
  const { job, run } = useFileJob(slot.maxCount);

  return (
    <section>
      <h3 className={FORM_SECTION_TITLE_CLASS_NAME}>사진 파일</h3>
      <div className="mt-3 flex items-center gap-3">
        {/* biome-ignore lint/performance/noImgElement: 백엔드가 이미 줄인 변환본을 그대로 보인다. */}
        <img
          alt=""
          className="size-14 shrink-0 rounded-lg bg-[var(--background)] object-cover"
          src={photo.image.thumb}
        />
        <span className="min-w-0 flex-1 text-[13px] text-[var(--muted)] tabular-nums">
          {imageMetaText(photo.image)}
        </span>
        <FilePickButton
          disabled={job.kind === 'busy' || !slot.storageEnabled}
          label="사진 바꾸기"
          onPick={(file) =>
            run(file, async (picked) =>
              onPhotoChange(await replacePortfolioImage(photo.id, picked)),
            )
          }
        />
      </div>
      <WarningBox recommended={photo.recommended} warnings={photo.warnings} />
      <JobStatus doneText="바꿨어요. 고객 사이트에는 1분 안에 보여요." job={job} />
    </section>
  );
}

function MobileSection({
  slot,
  photo,
  onPhotoChange,
}: {
  slot: PortfolioSlot;
  photo: PortfolioPhoto;
  onPhotoChange: (photo: PortfolioPhoto) => void;
}) {
  const { job, run } = useFileJob(slot.maxCount);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const mobile = photo.mobileImage;
  const send = (file: File) =>
    run(file, async (picked) => onPhotoChange(await putPortfolioMobileImage(photo.id, picked)));

  return (
    <section>
      <h3 className={`flex items-center gap-2 ${FORM_SECTION_TITLE_CLASS_NAME}`}>
        모바일 사진<span className={TAG_CLASS_NAME}>선택</span>
      </h3>
      {mobile ? (
        <div className="mt-3 flex items-center gap-3">
          {/* biome-ignore lint/performance/noImgElement: 백엔드가 이미 줄인 변환본을 그대로 보인다. */}
          <img
            alt=""
            className="h-14 w-8 shrink-0 rounded-lg bg-[var(--background)] object-cover"
            src={mobile.thumb}
          />
          <span className="min-w-0 flex-1 text-[13px] text-[var(--muted)] tabular-nums">
            {imageMetaText(mobile)}
          </span>
          <FilePickButton
            disabled={job.kind === 'busy' || !slot.storageEnabled}
            label="바꾸기"
            onPick={send}
          />
          <button
            className={TEXT_BUTTON_CLASS_NAME}
            disabled={job.kind === 'busy'}
            onClick={() => setIsConfirmOpen(true)}
            type="button"
          >
            삭제
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-col items-start gap-2 md:flex-row md:items-center md:justify-between md:gap-3">
          <span className="text-[13px] text-[var(--muted)]">
            모바일에서 너무 잘리면 세로 사진을 따로 올려 주세요. 권장{' '}
            {slot.mobile?.recommendedText.replace(/^세로 /, '')}.
          </span>
          <FilePickButton
            disabled={job.kind === 'busy' || !slot.storageEnabled}
            label="모바일 사진 올리기"
            onPick={send}
            withPlus
          />
        </div>
      )}
      <WarningBox recommended={photo.mobileRecommended} warnings={photo.mobileWarnings} />
      <JobStatus doneText="바꿨어요. 고객 사이트에는 1분 안에 보여요." job={job} />
      <DeleteConfirmDialog
        isOpen={isConfirmOpen}
        message="모바일 사진을 삭제할까요? 모바일에서도 기본 사진이 보여요. 되살릴 수 없어요."
        notFoundMessage="이미 삭제된 사진이에요."
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={async () => {
          onPhotoChange(await deletePortfolioMobileImage(photo.id));
          setIsConfirmOpen(false);
        }}
        title="모바일 사진 삭제"
      />
    </section>
  );
}

export function PortfolioPhotoDialog({
  slot,
  photo,
  onClose,
  onPhotoChange,
  onSaved,
  onDeleted,
}: PhotoDialogProps) {
  const [focal, setFocal] = useState<Focal>({ x: photo.focalX, y: photo.focalY });
  const [alt, setAlt] = useState(photo.alt ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const altChanged = slot.hasAlt && alt.trim() !== (photo.alt ?? '');
  const focalChanged = focal.x !== photo.focalX || focal.y !== photo.focalY;
  const isDirty = altChanged || focalChanged;

  // 다른 사진을 열면 초안을 그 사진 값으로 되돌린다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 사진이 바뀔 때만 초안을 다시 채운다.
  useEffect(() => {
    setFocal({ x: photo.focalX, y: photo.focalY });
    setAlt(photo.alt ?? '');
    setSaveError('');
  }, [photo.id]);

  async function save() {
    setIsSaving(true);
    setSaveError('');

    try {
      const saved = await updatePortfolioPhoto(photo.id, {
        ...(altChanged ? { alt: alt.trim() === '' ? null : alt.trim() } : {}),
        ...(focalChanged ? { focalX: focal.x, focalY: focal.y } : {}),
      });
      onSaved(saved);
    } catch {
      setSaveError(PORTFOLIO_MESSAGES.saveFailed);
    } finally {
      setIsSaving(false);
    }
  }

  const footer = (
    <>
      <button
        className={`mr-auto ${DANGER_BUTTON_CLASS_NAME}`}
        onClick={() => setIsDeleteOpen(true)}
        type="button"
      >
        사진 삭제
      </button>
      <button className={SECONDARY_BUTTON_CLASS_NAME} onClick={onClose} type="button">
        취소
      </button>
      <button
        className={PRIMARY_BUTTON_CLASS_NAME}
        disabled={!isDirty || isSaving}
        onClick={save}
        type="button"
      >
        {isSaving ? '저장 중...' : '저장'}
      </button>
    </>
  );

  return (
    <Modal
      description={slot.name}
      footer={footer}
      isOpen
      onClose={onClose}
      sheetOnMobile
      title={slot.kind === 'group' ? `${photo.position}번째 사진` : '사진'}
      widthClassName="w-[min(56rem,calc(100vw-2rem))]"
    >
      <div className="flex flex-col gap-6">
        <FocalSection focal={focal} onChange={setFocal} photo={photo} slot={slot} />
        {slot.hasAlt ? <AltSection onChange={setAlt} slot={slot} value={alt} /> : null}
        <FileSection onPhotoChange={onPhotoChange} photo={photo} slot={slot} />
        {slot.mobile ? (
          <MobileSection onPhotoChange={onPhotoChange} photo={photo} slot={slot} />
        ) : null}
        {saveError ? (
          <p className={ERROR_BOX_CLASS_NAME} role="alert">
            {saveError}
          </p>
        ) : null}
      </div>
      <DeleteConfirmDialog
        isOpen={isDeleteOpen}
        message="이 사진을 삭제할까요? 고객 사이트에서 1분 안에 사라지고 되살릴 수 없어요."
        notFoundMessage="이미 삭제된 사진이에요."
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={async () => {
          await deletePortfolioPhoto(photo.id);
          setIsDeleteOpen(false);
          onDeleted(photo.id);
        }}
        title="사진 삭제"
      />
    </Modal>
  );
}
