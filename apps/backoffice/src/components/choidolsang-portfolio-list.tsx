'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PortfolioThumbBox } from '@/components/choidolsang-portfolio-thumb';
import { Icon } from '@/components/icon';
import { ErrorNotice, GroupHead, Notice, PageHead } from '@/components/page-parts';
import {
  PORTFOLIO_GROUP_TITLES,
  slotCountText,
  slotRowLabel,
  unlistedSlotText,
} from '@/lib/choidolsang-portfolio';
import { listPortfolioSlots } from '@/lib/choidolsang-portfolio-api';
import type {
  PortfolioRatio,
  PortfolioSlotGroup,
  PortfolioSlotList,
  PortfolioThumb,
  PortfolioUnlistedName,
} from '@/lib/choidolsang-portfolio-types';
import { CARD_CLASS_NAME, FAINT_CLASS_NAME, FOCUS_CLASS_NAME } from '@/lib/ui';

// 포트폴리오 자리 목록 (명세 3절). 묶음별 카드 안 줄 목록, 줄 전체가 자리 화면 링크.

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'loaded'; data: PortfolioSlotList };

const GROUP_ORDER: PortfolioSlotGroup[] = ['common', 'concept', 'archive'];

const ROW_CLASS_NAME = `group grid min-h-20 cursor-pointer grid-cols-[100px_minmax(0,1fr)_16px] items-center gap-3 rounded-xl border-b border-[var(--line)]/40 px-2.5 py-3 transition-colors last:border-b-0 hover:bg-[var(--background)]/60 md:min-h-24 md:grid-cols-[128px_minmax(0,1fr)_88px_16px] md:gap-4 md:px-3.5 ${FOCUS_CLASS_NAME}`;

type RowProps = {
  slotKey: string;
  name: React.ReactNode;
  /** 보조기기·제목에 쓰는 글자 이름 */
  textName: string;
  subtitle: string;
  count: number;
  maxCount: number;
  ratio: PortfolioRatio;
  cover: PortfolioThumb | null;
};

function SlotRow({ slotKey, name, textName, subtitle, count, maxCount, ratio, cover }: RowProps) {
  const countText = slotCountText(count, maxCount);
  const isEmpty = count === 0;

  return (
    <li>
      <Link
        aria-label={slotRowLabel(textName, count, maxCount)}
        className={ROW_CLASS_NAME}
        href={`/choidolsang/portfolio/${slotKey}`}
      >
        <PortfolioThumbBox cover={cover} ratio={ratio} />
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-bold">{name}</span>
          <span className="mt-0.5 block truncate text-[13px] text-[var(--muted)]">
            {subtitle}
            <span className={`md:hidden ${isEmpty ? FAINT_CLASS_NAME : ''}`}> · {countText}</span>
          </span>
        </span>
        <span
          className={`hidden text-right text-[15px] font-bold tabular-nums md:block ${isEmpty ? FAINT_CLASS_NAME : ''}`}
        >
          {countText}
        </span>
        <Icon
          className="size-4 text-[var(--muted)]/70 transition group-hover:translate-x-0.5"
          name="chevron-right"
        />
      </Link>
    </li>
  );
}

/** 목록에 없는 자리 이름: 컨셉 {id} · 표지 (id는 고정폭) */
export function UnlistedSlotName({ name }: { name: PortfolioUnlistedName }) {
  const id = (
    <span className="font-mono" translate="no">
      {name.id}
    </span>
  );

  if (!name.label || !name.part) {
    return id;
  }

  return (
    <>
      {name.label} {id} · {name.part}
    </>
  );
}

function SlotGroups({ data }: { data: PortfolioSlotList }) {
  return (
    <>
      {GROUP_ORDER.map((group, index) => {
        const slots = data.slots.filter((slot) => slot.group === group);

        // 카탈로그가 비면 그 묶음을 숨긴다.
        if (slots.length === 0) {
          return null;
        }

        return (
          <section aria-label={PORTFOLIO_GROUP_TITLES[group]} key={group}>
            <div className={index === 0 ? '[&>div]:mt-5' : ''}>
              <GroupHead title={PORTFOLIO_GROUP_TITLES[group]} />
            </div>
            <ul className={`px-2 ${CARD_CLASS_NAME}`}>
              {slots.map((slot) => (
                <SlotRow
                  count={slot.count}
                  cover={slot.cover}
                  key={slot.key}
                  maxCount={slot.maxCount}
                  name={slot.name}
                  ratio={slot.previewRatio}
                  slotKey={slot.key}
                  subtitle={
                    slot.count === 0 && slot.fallbackNote
                      ? `${slot.listSubtitle} · ${slot.fallbackNote}`
                      : slot.listSubtitle
                  }
                  textName={slot.name}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {data.unlistedSlots.length > 0 ? (
        <section aria-label="목록에 없는 자리">
          <GroupHead title="목록에 없는 자리" />
          <p className="mb-3 text-[13px] text-[var(--muted)]">
            컨셉이나 기록이 목록에서 빠져 고객 사이트에 보이지 않는 사진이에요. 삭제만 할 수 있어요.
          </p>
          <ul className={`px-2 ${CARD_CLASS_NAME}`}>
            {data.unlistedSlots.map((slot) => (
              <SlotRow
                count={slot.count}
                cover={slot.cover}
                key={slot.key}
                maxCount={slot.count}
                name={<UnlistedSlotName name={slot.name} />}
                ratio={{ h: 1, w: 1 }}
                slotKey={slot.key}
                subtitle="고객 사이트에 보이지 않음"
                textName={unlistedSlotText(slot.name)}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

export function ChoidolsangPortfolioList() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  const load = useCallback(() => {
    setState({ kind: 'loading' });
    listPortfolioSlots()
      .then((data) => setState({ data, kind: 'loaded' }))
      .catch(() => setState({ kind: 'error' }));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <PageHead title="홈페이지" />
      <p className={`-mt-3 mb-1 text-[13px] ${FAINT_CLASS_NAME}`}>
        바꾼 사진은 고객 사이트에 1분 안에 반영돼요.
      </p>
      {state.kind === 'loading' ? (
        <div className="mt-5">
          <Notice text="불러오고 있습니다." />
        </div>
      ) : null}
      {state.kind === 'error' ? (
        <div className="mt-5">
          <ErrorNotice onRetry={load} text="홈페이지 사진을 불러오지 못했어요." />
        </div>
      ) : null}
      {state.kind === 'loaded' ? <SlotGroups data={state.data} /> : null}
    </>
  );
}
