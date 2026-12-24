import { IsIn, IsString, Length } from 'class-validator';

export class CreatePostDto {
  @IsString()
  @Length(1, 200)
  title!: string;

  @IsString()
  @Length(1, 5000)
  description!: string;

  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: string;
}
