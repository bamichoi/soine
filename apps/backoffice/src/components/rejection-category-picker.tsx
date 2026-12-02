'use client';

import { chipClassName } from '@/lib/ui';
import {
  REJECTION_CATEGORIES,
  REJECTION_CATEGORY_LABELS,
  type RejectionCategory,
} from '@/lib/rejection-category';

type RejectionCategoryPickerProps = {
  /** 고른 종류. 아직 고르지 않았으면 null */
  value: RejectionCategory | null;
  onChange: (value: RejectionCategory) => void;
  disabled?: boolean;
  /** 화면 읽기 프로그램용 묶음 이름 */
  legend?: string;
};

// 거절 사유 종류 고르기 (ADR-0025). 하나를 반드시 고른다(흰 카드·모달 안 칩).
export function RejectionCategoryPicker({
  value,
  onChange,
  disabled = false,
  legend = '거절 사유 종류',
}: RejectionCategoryPickerProps) {
  return (
    <fieldset className="flex flex-wrap gap-2" disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      {REJECTION_CATEGORIES.map((category) => (
        <button
          aria-pressed={value === category}
          className={chipClassName(value === category, 'card')}
          key={category}
          onClick={() => onChange(category)}
          type="button"
        >
          {REJECTION_CATEGORY_LABELS[category]}
        </button>
      ))}
    </fieldset>
  );
}
