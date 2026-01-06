import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { OmnichannelsyncController } from "./controllers/omnichannelsync.controller";
import {
  omnichannelsyncSchema,
  OmnichannelsyncSchema,
} from "./schema/omnichannelsync.schema";
import {
  omnichannelmessageSchema,
  OmnichannelmessageSchema,
} from "../omnichannel-message/schema/omnichannelmessage.schema";
import {
  messagingchannelSchema,
  MessagingChannelSchema,
} from "../messaging-channel/schema/messaging-channel.schema";
import { WebsocketsModule } from "../websockets/websockets.module";
import { OmnichannelsyncService } from "./services/omnichannelsync.service";
import { InstagramProviderService } from "./providers/instagram-provider.service";
// Future: import { FacebookProviderService } from './providers/facebook-provider.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: OmnichannelsyncSchema.name, schema: omnichannelsyncSchema },
    ]),
    MongooseModule.forFeature([
      { name: OmnichannelmessageSchema.name, schema: omnichannelmessageSchema },
    ]),
    MongooseModule.forFeature([
      { name: MessagingChannelSchema.name, schema: messagingchannelSchema },
    ]),
    WebsocketsModule,
  ],
  controllers: [OmnichannelsyncController],
  providers: [
    OmnichannelsyncService,
    InstagramProviderService,
    // Future: FacebookProviderService,
  ],
  exports: [MongooseModule, OmnichannelsyncService],
})
export class OmnichannelsyncModule {}
