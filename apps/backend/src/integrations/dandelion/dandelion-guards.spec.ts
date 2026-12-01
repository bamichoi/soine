import type { Type } from '@nestjs/common';
import { GUARDS_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ADMIN_SERVICE_KEY, AdminSessionGuard } from '../../admin-auth/admin-session.guard';
import { AppModule } from '../../app.module';
import { DandelionActorGuard } from './dandelion-actor';
import {
  DANDELION_SERVICE_ROUTES,
  DANDELION_SERVICES,
  DANDELION_V1_ROUTE,
} from './dandelion-constants';
import { DANDELION_ACTION_KEY, DANDELION_SERVICE_KEY } from './dandelion-request';
import { DandelionSignatureGuard } from './dandelion-signature.guard';

// ADR-0020 3-8: 연동 컨트롤러는 모두 서명 가드와 서비스 데코레이터를 단다.
// ADR-0021 7-2: 서명 가드 바로 뒤에 실행자(actor) 가드를 단다(DTO 검증 전에 actor·context를 떼어 낸다).
// 세션 가드(AdminSessionGuard)와 섞지 않는다.

// 두 서비스 키를 모두 받는 연동 컨트롤러(경로). 여기에 넣을 때는 사람이 확인한다.
const ANY_SERVICE_PATHS = new Set([DANDELION_V1_ROUTE]);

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

function pathOf(controller: Type): string {
  const path: string | string[] = Reflect.getMetadata(PATH_METADATA, controller);
  return (Array.isArray(path) ? path.join(',') : path).replace(/^\/+|\/+$/g, '');
}

function handlersOf(controller: Type): ((...args: unknown[]) => unknown)[] {
  const prototype = controller.prototype as Record<string, unknown>;

  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== 'constructor')
    .map((name) => prototype[name])
    .filter((value): value is (...args: unknown[]) => unknown => typeof value === 'function');
}

const dandelionControllers = [...new Set(collectControllers(AppModule))].filter((controller) =>
  pathOf(controller).startsWith('integrations/'),
);

describe('dandelion controller guards', () => {
  it('finds the ping, per-service openapi and choidolsang controllers', () => {
    expect(dandelionControllers.map(pathOf).sort()).toEqual([
      DANDELION_V1_ROUTE,
      `${DANDELION_V1_ROUTE}/choidolsang`,
      `${DANDELION_V1_ROUTE}/choidolsang/concepts`,
      `${DANDELION_V1_ROUTE}/choidolsang/inquiries`,
      `${DANDELION_V1_ROUTE}/choidolsang/reservations`,
      `${DANDELION_V1_ROUTE}/goodplace`,
    ]);
  });

  it.each(
    dandelionControllers.map((controller) => [pathOf(controller), controller]),
  )('%s uses the signature and actor guards and declares its service', (path, controller) => {
    const guards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
    const service = Reflect.getMetadata(DANDELION_SERVICE_KEY, controller);

    expect(String(path).startsWith(`${DANDELION_V1_ROUTE}`)).toBe(true);
    expect(guards).toContain(DandelionSignatureGuard);
    expect(guards.indexOf(DandelionActorGuard)).toBe(guards.indexOf(DandelionSignatureGuard) + 1);
    expect(guards).not.toContain(AdminSessionGuard);
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, controller)).toBeUndefined();

    if (ANY_SERVICE_PATHS.has(String(path))) {
      expect(service).toBe('any');
    } else {
      // 경로의 서비스와 받는 키의 서비스가 같아야 한다(Issue #57). 다른 키는 403 service_not_allowed.
      expect(DANDELION_SERVICES).toContain(service);
      const route = DANDELION_SERVICE_ROUTES[service as keyof typeof DANDELION_SERVICE_ROUTES];
      expect(path === route || String(path).startsWith(`${route}/`)).toBe(true);
    }

    for (const handler of handlersOf(controller as Type)) {
      const handlerService = Reflect.getMetadata(DANDELION_SERVICE_KEY, handler);

      // 메서드에서 다른 서비스로 덮어쓰지 않는다. 감사 로그 동작 이름은 모든 메서드에 단다.
      expect(handlerService === undefined || handlerService === service).toBe(true);
      expect(Reflect.getMetadata(DANDELION_ACTION_KEY, handler)?.action).toEqual(
        expect.any(String),
      );
    }
  });

  it('opens only choidolsang business endpoints in phase 1', () => {
    // 굿플레이스는 명세 문서(openapi.get)만 있다.
    const services = dandelionControllers
      .filter((controller) => !ANY_SERVICE_PATHS.has(pathOf(controller)))
      .filter((controller) =>
        handlersOf(controller).some(
          (handler) => Reflect.getMetadata(DANDELION_ACTION_KEY, handler)?.action !== 'openapi.get',
        ),
      )
      .map((controller) => Reflect.getMetadata(DANDELION_SERVICE_KEY, controller));

    expect(new Set(services)).toEqual(new Set(['choidolsang']));
  });
});
