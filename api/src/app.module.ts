import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { TimetableModule } from './timetable/timetable.module';

@Module({
  imports: [TimetableModule],
  controllers: [HealthController],
})
export class AppModule {}
