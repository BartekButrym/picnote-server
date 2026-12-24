import { IsIn, IsString, Length, ValidateIf } from 'class-validator';

/** Unlike @IsOptional(), lets a field be omitted but not set to null */
const IsOmittable = () =>
  ValidateIf((_, value: unknown) => value !== undefined);

export class UpdatePostDto {
  @IsOmittable()
  @IsString()
  @Length(1, 200)
  title?: string;

  @IsOmittable()
  @IsString()
  @Length(1, 5000)
  description?: string;

  @IsOmittable()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType?: string;
}
