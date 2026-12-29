import { Module } from '@nestjs/common';
import { TimetableController, TrainsController } from './timetable.controller';
import { TimetableService } from './timetable.service';

@Module({
  controllers: [TimetableController, TrainsController],
  providers: [TimetableService],
})
export class TimetableModule {}
