import { Module } from '@nestjs/common';
import { CoreModule } from '@core/core.module.js';

@Module({
  imports: [
    CoreModule,
    // Feature modules (src/modules/*) are registered here.
  ],
})
export class AppModule {}
