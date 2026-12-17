import type { Metadata } from 'next';
import { PageHead } from '@/components/page-head';
import { NOTICES } from '@/content/notices';

export const metadata: Metadata = {
  title: '공지',
};

export default function NoticePage() {
  return (
    <div className="pb-20">
      <PageHead title="Notice" />
      <div className="px-(--gutter)">
        {NOTICES.length === 0 ? (
          <p className="text-muted">등록된 공지가 없어요.</p>
        ) : (
          <ul>
            {NOTICES.map((notice) => (
              <li
                key={notice.id}
                className="flex justify-between gap-4 border-line border-t py-2.5 text-sm"
              >
                <span>{notice.title}</span>
                <time dateTime={notice.date} className="flex-none text-muted">
                  {notice.date}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
