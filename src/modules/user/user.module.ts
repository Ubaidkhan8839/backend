import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserController } from './controllers/user.controller';
import { userSchema, UserSchema } from './schema/user.schema';
import { UserService } from './services/user.service';
import { extensionSchema, ExtensionSchema } from '../extension/schema/extension.schema';
import { tenantSchema, TenantSchema } from '../tenant/schema/tenant.schema';
import { managerSchema, ManagerSchema } from '../manager/schema/manager.schema';
import { licenseSchema, LicenseSchema } from "../master-admin/schema/license.schema";

@Module( {
    imports: [
        MongooseModule.forFeature( [
            { name: UserSchema.name, schema: userSchema },
            { name: ExtensionSchema.name, schema: extensionSchema },
            { name: TenantSchema.name, schema: tenantSchema },
            { name: ManagerSchema.name, schema: managerSchema },
            { name: LicenseSchema.name, schema: licenseSchema },
        ] ) ],
    controllers: [ UserController ],
    providers: [ UserService ],
    exports: [ MongooseModule ]
} )
export class UserModule { }
