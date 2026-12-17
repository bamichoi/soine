type PageHeadProps = {
  /** 영문 제목. 화면에는 대문자로 보인다 */
  title: string;
  /** 위에 사진이 있으면 헤더 높이만큼 띄우지 않는다 */
  afterPhoto?: boolean;
};

/**
 * 페이지 제목 머리 (명세 10-3): 12px 대문자, 왼쪽 20px.
 * 문서 위에서 132px(헤더 60px + 72px)에 놓고, 아래 내용과 17px 띄운다. 설명 문구는 두지 않는다.
 */
export function PageHead({ title, afterPhoto = false }: PageHeadProps) {
  const top = afterPhoto ? 'pt-[72px]' : 'pt-[calc(var(--header-h)+72px)]';
  return (
    <div className={`px-(--gutter) pb-[17px] ${top}`}>
      <h1 className="text-[12px] uppercase leading-[normal]">{title}</h1>
    </div>
  );
}
