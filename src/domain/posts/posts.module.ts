import { Module } from '@nestjs/common';
import { AuthModule } from '../users/auth/auth.module.js';
import { PostsController } from './posts.controller.js';
import { PostsService } from './posts.service.js';
import { ImageResultsConsumer } from './image-results.consumer.js';

@Module({
  imports: [AuthModule],
  controllers: [PostsController],
  providers: [PostsService, ImageResultsConsumer],
})
export class PostsModule {}
