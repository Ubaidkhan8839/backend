import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DroppedCallsReportController } from './controllers/dropped-calls-report.controller';
import { DroppedCallsReportService } from './services/dropped-calls-report.service';
import { cdrsSchema, CdrsSchema } from '../cdrs/schema/cdrs.schema';

@Module( {
    imports: [ MongooseModule.forFeature(
        [
            { name: CdrsSchema.name, schema: cdrsSchema },
        ]
    ) ],
    providers: [ DroppedCallsReportService ],
    controllers: [ DroppedCallsReportController ]
} )
export class DroppedCallsReportModule { }