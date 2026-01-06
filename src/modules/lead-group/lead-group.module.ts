import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LeadGroupSchema, leadGroupSchema } from './schema/lead-group.schema';
import { LeadGroupController } from './controllers/lead-group.controller';
import { LeadGroupService } from './services/lead-group.service';
import { LeadManagementModule } from '../lead-management/lead-management.module';
import { LeadsInQueueSchema, leadsInQueueSchema } from '../lead-management/schema/leads-in-queue.schema';
import { managerSchema, ManagerSchema } from '../manager/schema/manager.schema';
import { LeadManagementSchema, leadManagementSchema } from '../lead-management/schema/lead-management.schema';

@Module({
    imports:[MongooseModule.forFeature([ { name : LeadGroupSchema.name , schema : leadGroupSchema } , { name: ManagerSchema.name, schema: managerSchema } , { name : LeadsInQueueSchema.name , schema : leadsInQueueSchema } , { name : LeadManagementSchema.name , schema : leadManagementSchema } ])
// , forwardRef(() => LeadManagementModule)
	    ],
    controllers : [LeadGroupController],
    providers:[LeadGroupService],
    exports : [MongooseModule]
})
export class LeadGroupModule {}

