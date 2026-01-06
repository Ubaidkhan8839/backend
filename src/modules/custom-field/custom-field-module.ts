import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CustomFieldsController } from './controllers/custom-field-controller';
import { CustomFieldsService } from './services/custom-field-service';
import { CustomFieldSchema, customfieldschema } from './schema/custom-field-schema';

@Module( {
     imports: [ MongooseModule.forFeature( [ { name: CustomFieldSchema.name, schema: customfieldschema } ] ) ],
     controllers: [ CustomFieldsController ],
     providers: [ CustomFieldsService ]
} )
export class CustomFieldsModule { }
