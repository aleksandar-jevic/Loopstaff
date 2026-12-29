import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  type MessageEvent,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { type Observable, interval, map, merge, takeUntil, last } from 'rxjs';
import { CreateTrainDto, UpdateTrainDto, VersionQuery } from './dto';
import { TimetableService } from './timetable.service';

const HEARTBEAT_MS = 25_000;

@Controller('api/timetable')
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}

  @Get()
  view() {
    return this.timetable.view();
  }

  /** The whole timetable on connect and after every change, plus a heartbeat for proxies. */
  @Sse('events')
  events(): Observable<MessageEvent> {
    const views = this.timetable.watch();
    return merge(
      views.pipe(map((view) => ({ type: 'timetable', id: String(view.revision), data: view }))),
      interval(HEARTBEAT_MS).pipe(
        map(() => ({ type: 'heartbeat', data: '' })),
        takeUntil(views.pipe(last())),
      ),
    );
  }

  @Get('published')
  published() {
    return this.timetable.published();
  }

  @Post('publish')
  @HttpCode(200)
  publish() {
    return this.timetable.publish();
  }
}

/** Every change answers with the whole timetable, because one train can affect all others. */
@Controller('api/trains')
export class TrainsController {
  constructor(private readonly timetable: TimetableService) {}

  @Post()
  create(@Body() dto: CreateTrainDto) {
    return this.timetable.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTrainDto) {
    return this.timetable.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @Query() { version }: VersionQuery) {
    return this.timetable.remove(id, version);
  }
}
