import type { Type } from '@nestjs/common';
import { GUARDS_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { isAdminService } from '../admin-session/admin-service';
import { AppModule } from '../app.module';
import { DANDELION_V1_ROUTE } from '../integrations/dandelion/dandelion-constants';
import { AdminAuthController } from './admin-auth.controller';
import { ANY_ADMIN_SERVICE } from './admin-auth.service';
import { ADMIN_SERVICE_KEY, AdminSessionGuard } from './admin-session.guard';

// ADR-0014 완화 전략 1: 세션이 모든 서비스에 공통이므로 가드를 빠뜨린 컨트롤러는
// 다른 서비스 관리자에게 열린다. 앱에 등록된 모든 컨트롤러를 모아 가드와 서비스가 맞는지 확인한다.

// 로그인 없이 열리는 컨트롤러(경로). 여기에 넣을 때는 사람이 확인한다.
// choidolsang/public: 초이돌상 포트폴리오 공개 API(읽기 전용, ADR-0031 결정 6). 사람이 확정해야 함.
const PUBLIC_CONTROLLER_PATHS = new Set(['health', 'admin/auth', 'choidolsang/public']);

// 단델리온 연동 컨트롤러는 세션이 아니라 서명 가드(DandelionSignatureGuard)를 단다.
// dandelion-guards.spec.ts가 따로 확인한다(ADR-0020 3-8).
function isDandelionController(path: string): boolean {
  return path === DANDELION_V1_ROUTE || path.startsWith(`${DANDELION_V1_ROUTE}/`);
}

// 서비스 공통 컨트롤러(경로): 로그인했고 어느 서비스든 권한이 있으면 통과한다(ADR-0015).
// RequireAnyAdminService + AdminSessionGuard를 달아야 한다. 여기에 넣을 때는 사람이 확인한다.
// admin/push: 기기 웹 푸시 구독(본인 구독만 다룬다, ADR-0027 3절). 사람이 확정해야 함.
const ANY_SERVICE_CONTROLLER_PATHS = new Set(['admin/accounts', 'admin/push']);

// 공개 컨트롤러 안에서 로그인을 확인하는 메서드. [컨트롤러, 메서드 이름]
const GUARDED_PUBLIC_HANDLERS: [Type, string][] = [[AdminAuthController, 'changePassword']];

type ModuleRef = Type | { module: Type } | Promise<unknown> | undefined;

function collectControllers(moduleRef: ModuleRef, seen = new Set<Type>()): Type[] {
  if (!moduleRef || moduleRef instanceof Promise) {
    return [];
  }

  const moduleClass = 'module' in moduleRef ? moduleRef.module : moduleRef;

  if (seen.has(moduleClass)) {
    return [];
  }

  seen.add(moduleClass);
  const imports: ModuleRef[] = Reflect.getMetadata(MODULE_METADATA.IMPORTS, moduleClass) ?? [];
  const controllers: Type[] = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, moduleClass) ?? [];

  return [...controllers, ...imports.flatMap((imported) => collectControllers(imported, seen))];
}

function getControllerPath(controller: Type): string {
  const path: string | string[] = Reflect.getMetadata(PATH_METADATA, controller);
  return (Array.isArray(path) ? path.join(',') : path).replace(/^\/+|\/+$/g, '');
}

function getHandlers(controller: Type): ((...args: unknown[]) => unknown)[] {
  const prototype = controller.prototype as Record<string, unknown>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => prototype[name])
    .filter((value): value is (...args: unknown[]) => unknown => typeof value === 'function');
}

const controllers = [...new Set(collectControllers(AppModule))].filter(
  (controller) => !isDandelionController(getControllerPath(controller)),
);
const serviceControllers = controllers.filter((controller) => {
  const path = getControllerPath(controller);
  return !PUBLIC_CONTROLLER_PATHS.has(path) && !ANY_SERVICE_CONTROLLER_PATHS.has(path);
});
const anyServiceControllers = controllers.filter((controller) =>
  ANY_SERVICE_CONTROLLER_PATHS.has(getControllerPath(controller)),
);

describe('admin controller guards', () => {
  it('finds the service controllers', () => {
    expect(serviceControllers.length).toBeGreaterThanOrEqual(10);
  });

  it.each(
    serviceControllers.map((controller) => [getControllerPath(controller), controller]),
  )('%s is guarded for its own service', (path, controller) => {
    const [prefix, service] = String(path).split('/');

    // 공개 목록 밖의 컨트롤러는 모두 admin/<service>/ 아래에 있어야 한다.
    expect(prefix).toBe('admin');
    expect(isAdminService(service)).toBe(true);

    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
    expect(guards).toContain(AdminSessionGuard);
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, controller)).toBe(service);

    // 메서드에서 다른 서비스(또는 '아무 서비스')로 덮어쓰지 않는다.
    for (const handler of getHandlers(controller as Type)) {
      const handlerService = Reflect.getMetadata(ADMIN_SERVICE_KEY, handler);
      expect(handlerService === undefined || handlerService === service).toBe(true);
    }
  });

  it('finds every shared (any-service) controller', () => {
    expect(anyServiceControllers.map(getControllerPath).sort()).toEqual(
      [...ANY_SERVICE_CONTROLLER_PATHS].sort(),
    );
  });

  it.each(
    anyServiceControllers.map((controller) => [getControllerPath(controller), controller]),
  )('%s requires a login with any service access', (_path, controller) => {
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
    expect(guards).toContain(AdminSessionGuard);
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, controller)).toBe(ANY_ADMIN_SERVICE);

    for (const handler of getHandlers(controller as Type)) {
      const handlerService = Reflect.getMetadata(ADMIN_SERVICE_KEY, handler);
      expect(handlerService === undefined || handlerService === ANY_ADMIN_SERVICE).toBe(true);
    }
  });

  it.each(
    GUARDED_PUBLIC_HANDLERS.map(([controller, name]) => [
      `${getControllerPath(controller)}.${name}`,
      controller,
      name,
    ]),
  )('%s requires a login even in a public controller', (_label, controller, name) => {
    const handler = (controller as Type).prototype[name as string];
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, handler) ?? [];

    expect(guards).toContain(AdminSessionGuard);
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, handler)).toBe(ANY_ADMIN_SERVICE);
  });
});
