import { HttpStatus, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ADMIN_SERVICE_KEY, AdminSessionGuard } from '../../admin-auth/admin-session.guard';
import { ChoidolsangInquiriesController } from './inquiries.controller';
import type { ChoidolsangInquiriesService } from './inquiries.service';

// ADR-0030: 문의 숨김 삭제 API
describe('ChoidolsangInquiriesController remove', () => {
  const handler = ChoidolsangInquiriesController.prototype.remove;

  it('is DELETE :code with 204', () => {
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.DELETE);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':code');
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(HttpStatus.NO_CONTENT);
  });

  it('needs a choidolsang session like the other inquiry APIs', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, ChoidolsangInquiriesController)).toContain(
      AdminSessionGuard,
    );
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, ChoidolsangInquiriesController)).toBe(
      'choidolsang',
    );
    // 메서드에서 서비스를 덮어쓰지 않는다.
    expect(Reflect.getMetadata(ADMIN_SERVICE_KEY, handler)).toBeUndefined();
  });

  it('hides the inquiry through the service', async () => {
    const service = { remove: jest.fn(() => Promise.resolve()) };
    const controller = new ChoidolsangInquiriesController(
      service as unknown as ChoidolsangInquiriesService,
    );

    await expect(controller.remove('7k3fq9am')).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith('7k3fq9am');
  });
});
