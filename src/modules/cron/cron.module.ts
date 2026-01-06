import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CronService } from './services/cron.service';
import { PredictiveCalculationSchema, predictiveCalculationSchema } from '../campaigns/inbound-campaign/schema/predictive-calculation.schema';
import { CdrsSchema, cdrsSchema } from '../cdrs/schema/cdrs.schema';      
import { CdrsArchiveSchema, cdrsArchiveSchema } from "../cdrs/schema/cdrs-archive.schema";   
import { CdrsArchiveService } from '../cdrs/services/cdrs-archive.service';   
import { CDRSArchieveSearchService } from "src/modules/cdrs/services/cdrs-archive-search.service";  

import { RecordingsSchema, recordingsSchema } from "../recordings/schema/recordings.schema";   
import { RecordingsService } from '../recordings/services/recordings.service';   
import { TenantSchema, tenantSchema } from "../tenant/schema/tenant.schema";   

import { LeadManagementSchema, leadManagementSchema } from '../lead-management/schema/lead-management.schema';


@Module( {
    imports: [
        MongooseModule.forFeature( [
            { name: PredictiveCalculationSchema.name, schema: predictiveCalculationSchema },
            { name: CdrsSchema.name, schema: cdrsSchema },   
            { name: CdrsArchiveSchema.name, schema: cdrsArchiveSchema },     
            { name: RecordingsSchema.name, schema: recordingsSchema },   
            { name: TenantSchema.name, schema: tenantSchema },   
            
            { name: LeadManagementSchema.name, schema: leadManagementSchema },   
        ] )
    ],
    providers: [ CronService, CdrsArchiveService, CDRSArchieveSearchService, RecordingsService ]
} )
export class CronModule { }

