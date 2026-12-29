import { PartialType } from '@nestjs/mapped-types';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { STATIONS } from './line';
import { TRAIN_KINDS, type TrainKind } from './timetable.types';

const LOOPS = STATIONS.filter((s) => s.tracks >= 2).map((s) => s.code);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTrainDto {
  @Transform(trim)
  @IsString()
  @Length(1, 8)
  code!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 60)
  name!: string;

  @IsIn(TRAIN_KINDS)
  kind!: TrainKind;

  @Transform(trim)
  @IsString()
  @Length(1, 40)
  engine!: string;

  /** Trains start and end where there is a loop to stand in. */
  @IsIn(LOOPS)
  from!: string;

  @IsIn(LOOPS)
  to!: string;

  /** Minutes after midnight. */
  @IsInt()
  @Min(0)
  @Max(24 * 60 - 1)
  depart!: number;

  /** Extra minutes per loop, for example { "BECK": 4 }. Checked in the service. */
  @IsOptional()
  @IsObject()
  holds?: Record<string, number>;
}

export class UpdateTrainDto extends PartialType(CreateTrainDto) {
  /** The version the edit started from. */
  @IsInt()
  version!: number;
}

export class VersionQuery {
  @Type(() => Number)
  @IsInt()
  version!: number;
}
