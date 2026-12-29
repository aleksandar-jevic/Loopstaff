import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get()
  root() {
    return {
      service: 'Loopstaff',
      version: '1.0.0',
      health: '/health',
      timetable: '/api/timetable',
      trains: '/api/trains',
      events: '/api/timetable/events',
    };
  }

  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'Loopstaff',
    };
  }
}
