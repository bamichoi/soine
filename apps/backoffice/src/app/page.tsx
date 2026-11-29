import { redirect } from 'next/navigation';

// 로그인 화면이 이미 로그인한 관리자를 권한 있는 첫 서비스로 보낸다(ADR-0014 결정 5).
export default function RootPage() {
  redirect('/login');
}
