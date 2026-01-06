import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MissedcallreportController } from './controllers/missed-call-report.controller';
import { MissedcallreportService } from '../missed-call-report/services/missed-call-report.service';
import { cdrsSchema, CdrsSchema } from '../cdrs/schema/cdrs.schema';

@Module( {
    imports: [ MongooseModule.forFeature(
        [
            { name: CdrsSchema.name, schema: cdrsSchema },
        ]
    ) ],
    providers: [ MissedcallreportService ],
    controllers: [ MissedcallreportController ]
} )
export class MissedcallreportModule { }


