import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { UpdatePostDto } from './update-post.dto.js';

describe('UpdatePostDto', () => {
  const validate = (body: unknown) =>
    new ValidationPipe({ transform: true }).transform(body, {
      type: 'body',
      metatype: UpdatePostDto,
    }) as Promise<UpdatePostDto>;

  it('accepts a partial update', async () => {
    await expect(validate({ title: 'New' })).resolves.toMatchObject({
      title: 'New',
    });
  });

  it.each(['title', 'description', 'contentType'])(
    'rejects null in %s',
    async (field) => {
      await expect(validate({ [field]: null })).rejects.toThrow(
        BadRequestException,
      );
    },
  );
});
