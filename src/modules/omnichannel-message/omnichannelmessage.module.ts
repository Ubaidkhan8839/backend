import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { OmnichannelmessageController } from './controllers/omnichannelmessage.controller';
import { OmnichannelmessageService } from './services/omnichannelmessage.service';
import { omnichannelmessageSchema, OmnichannelmessageSchema } from './schema/omnichannelmessage.schema';
import { omnichannelsyncSchema, OmnichannelsyncSchema } from '../omnichannel-sync/schema/omnichannelsync.schema';
import { messagingchannelSchema, MessagingChannelSchema } from '../messaging-channel/schema/messaging-channel.schema';
import { WebsocketsModule } from '../websockets/websockets.module';
import { InstagramProviderService } from '../omnichannel-sync/providers/instagram-provider.service';
// Future: import { FacebookProviderService } from '../omnichannel-sync/providers/facebook-provider.service';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: OmnichannelmessageSchema.name, schema: omnichannelmessageSchema }
        ]),
        MongooseModule.forFeature([
            { name: OmnichannelsyncSchema.name, schema: omnichannelsyncSchema }
        ]),
        MongooseModule.forFeature([
            { name: MessagingChannelSchema.name, schema: messagingchannelSchema }
        ]),
        WebsocketsModule
    ],
    controllers: [OmnichannelmessageController],
    providers: [
        OmnichannelmessageService,
        InstagramProviderService,
        // Future: FacebookProviderService,
    ],
    exports: [
        MongooseModule,
        OmnichannelmessageService,
    ],
})
export class OmnichannelmessageModule { }