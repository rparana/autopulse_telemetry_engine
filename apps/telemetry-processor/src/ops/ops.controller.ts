import { Controller, Get, Param, Post } from '@nestjs/common';
import { OpsRealtimeService, type OpsSnapshot } from './ops-realtime.service.js';

@Controller('ops')
export class OpsController {
  constructor(private readonly opsRealtimeService: OpsRealtimeService) {}

  @Get('snapshot')
  getSnapshot(): Promise<OpsSnapshot> {
    return this.opsRealtimeService.buildSnapshot();
  }

  @Post('alerts/:vin/dispatch')
  dispatchRescue(
    @Param('vin') vin: string,
  ): Promise<{ dispatched: boolean; vin: string }> {
    return this.opsRealtimeService.dispatchRescue(vin);
  }
}
