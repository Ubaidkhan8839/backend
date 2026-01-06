import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import {
  OmnichannelsyncDocument,
  OmnichannelsyncSchema,
} from "../schema/omnichannelsync.schema";
import {
  OmnichannelmessageDocument,
  OmnichannelmessageSchema,
} from "../../omnichannel-message/schema/omnichannelmessage.schema";
import {
  MessagingChannelDocument,
  MessagingChannelSchema,
} from "../../messaging-channel/schema/messaging-channel.schema";
import { SocketService } from "../../websockets/websockets.gateway";
import { InstagramProviderService } from "../providers/instagram-provider.service";
import { IChannelProvider } from "../providers/channel-provider.interface";

@Injectable()
export class OmnichannelsyncService {
  private providers: Map<string, IChannelProvider> = new Map();

  constructor(
    @InjectModel(OmnichannelsyncSchema.name)
    private readonly omnichannel_sync: Model<OmnichannelsyncDocument>,
    @InjectModel(OmnichannelmessageSchema.name)
    private readonly omnichannel_message: Model<OmnichannelmessageDocument>,
    @InjectModel(MessagingChannelSchema.name)
    private readonly messaging_channel: Model<MessagingChannelDocument>,
    private readonly instagramProvider: InstagramProviderService,
    private readonly socketService: SocketService,
    private readonly commonDbFn: CommonDBFunctions
  ) {
    // Register channel providers
    this.providers.set("instagram", this.instagramProvider);
    // Future: this.providers.set('facebook', this.facebookProvider);
    // Future: this.providers.set('webchat', this.webchatProvider);
  }

  /**
   * Main webhook handler for all channels
   * Routes to appropriate channel provider based on channel type
   */
  async handleWebhook(channelType: string, payload: any) {
    try {
      const provider = this.providers.get(channelType);
      if (!provider) {
        throw new Error(`Unknown channel type: ${channelType}`);
      }

      // Parse inbound messages
      const messages = provider.parseInboundMessage(payload);

      for (const parsed of messages) {
        await this.processInboundMessage(channelType, parsed);
      }

      // Parse status updates (delivered, read, etc.)
      const statusUpdates = provider.parseStatusUpdate(payload);

      for (const update of statusUpdates) {
        await this.processStatusUpdate(update);
      }

      return { ok: true };
    } catch (error) {
      console.error("Webhook processing error:", error);
      return { ok: false, error: (error as Error).message };
    }
  }

  /**
   * Process inbound message from any channel
   * 1. Find channel configuration
   * 2. Save message to omnichannelmessage
   * 3. Check if conversation is already assigned
   * 4. Route via WebSocket (assigned agent or available agents)
   */
  private async processInboundMessage(channelType: string, parsed: any) {
    try {
      console.log(
        `📨 Processing inbound ${channelType} message:`,
        parsed.provider_message_id
      );

      // Step 1: Lookup channel configuration
      const channel = await this.findChannelByIdentifiers(
        channelType,
        parsed.channel_identifiers
      );

      if (!channel) {
        console.error(
          `❌ Channel not found for ${channelType}:`,
          parsed.channel_identifiers
        );
        return;
      }

      console.log(`✅ Found channel: ${channel.name} (${channel.uuid})`);

      // Step 2: Prepare message document
      const messageDoc = {
        // Channel info
        channel_type: channelType,
        channel_uuid: channel.uuid,
        messaging_channel_uuid: channel.uuid, // backward compatibility

        // Provider message ID (for idempotency)
        provider_message_id: parsed.provider_message_id,

        // Channel identifiers
        channel_identifiers: parsed.channel_identifiers,

        // Participants
        from_number: parsed.from, // IGID for Instagram
        to: parsed.to,

        // Content
        direction: "inbound",
        text_content: parsed.text_content,
        text_type: parsed.message_type,
        message_type: "1", // "1" = received (backward compatibility)

        // Attachments
        attachments: parsed.attachments,

        // Status
        status: "received",
        notification_type: "0", // received

        // Metadata  
        timestamp: parsed.timestamp,
        raw_payload: parsed.raw_payload,

        // Tenant
        tenant_uuid: channel.tenant_uuid,

        // Unread flag
        is_unread: true,
        unread_message: "1", // backward compatibility

        // User (agent) - will be set when accepted
        user_uuid: "",
      };

      // Step 3: Upsert message (idempotent using provider_message_id)
      // const result = await this.omnichannel_message.updateOne(
      //   { provider_message_id: parsed.provider_message_id },
      //   {
      //     $setOnInsert: messageDoc,
      //     $set: { status: "received" },
      //   },
      //   { upsert: true }
      // );
      const result = await this.omnichannel_message.updateOne(
        { provider_message_id: parsed.provider_message_id },
        {
          $setOnInsert: messageDoc,
        },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        console.log(`✅ New message saved: ${parsed.provider_message_id}`);
      } else {
        console.log(
          `ℹ️ Message already exists (idempotent): ${parsed.provider_message_id}`
        );
        return; // Already processed
      }

      // Step 4: Check if conversation is already assigned to an agent
      const session = await this.omnichannel_sync
        .findOne({
          channel_type: channelType,
          contact_identifier: parsed.from,
          status: "active",
        })
        .lean();

      const isAssigned =
        !!session &&
        session.user_uuid &&
        String(session.user_uuid).trim() !== "";

      console.log(`🔍 Conversation assigned: ${isAssigned}`);

      // Step 5: Route via WebSocket
      const notificationPayload = {
        event: isAssigned
          ? "omnichannel_new_message"
          : "omnichannel_new_conversation",
         channelType,
        channelUuid: channel.uuid,
        from: parsed.from,
        to: parsed.to,
        messageBody: parsed.text_content,
        messageId: parsed.provider_message_id,
        timestamp: parsed.timestamp,
        channelIdentifiers: parsed.channel_identifiers,
      };

      if (isAssigned) {
        // ✅ Assigned → send directly to the agent
        console.log(`📤 Routing to assigned agent: ${session.user_uuid}`);

        // Use your existing socketService emit method
        // Adjust this based on your actual SocketService API
        this.socketService.server.emit(
          `user:${session.user_uuid}`,
          notificationPayload
        );
      } else {
        // ❌ Unassigned → notify all available agents for this channel
        console.log(`📢 Broadcasting to available agents for ${channelType}`);

        // Broadcast to all connected clients
        // Adjust this based on your actual SocketService API
        this.socketService.emitOmnichannelMessage(notificationPayload);
        // this.socketService.server.emit(
        //   `channel:${channelType}:new_conversation`,
        //   notificationPayload
        // );
      }

      console.log(`✅ Message processing complete`);
    } catch (error) {
      console.error("Error processing inbound message:", error);
    }
  }

  /**
   * Process status updates (delivered, read, etc.)
   */
  private async processStatusUpdate(update: any) {
    try {
      console.log(
        `📊 Processing status update: ${update.provider_message_id} → ${update.status}`
      );

      await this.omnichannel_message.updateOne(
        { provider_message_id: update.provider_message_id },
        {
          $set: {
            status: update.status,
            status_updated_at: update.timestamp,
            notification_type:
              update.status === "delivered"
                ? "1"
                : update.status === "read"
                ? "2"
                : "0",
          },
        }
      );

      console.log(`✅ Status updated`);
    } catch (error) {
      console.error("Error processing status update:", error);
    }
  }

  /**
   * Find messaging channel by channel-specific identifiers
   */
  private async findChannelByIdentifiers(
    channelType: string,
    identifiers: any
  ): Promise<any> {
    let query: any = { type: channelType };

    if (channelType === "instagram") {
      // Match by Instagram Business Account ID
      query["customFields.instagram_business_account_id"] =
        identifiers.instagram_business_account_id;
    } else if (channelType === "whatsapp") {
      // Match by phone_number_id
      query["customFields.phone_number_id"] = identifiers.phone_number_id;
    }

    return this.messaging_channel.findOne(query).lean();
  }
  //   private async findChannelByIdentifiers(channelType: string, identifiers: any): Promise<any> {
  //     console.log('🔍 Looking for channel:', channelType, JSON.stringify(identifiers, null, 2));

  //     // Get all channels of this type
  //     const channels = await this.messaging_channel.find({
  //         type: new RegExp(`^${channelType}$`, 'i')  // Case insensitive
  //     }).lean();

  //     console.log(`📋 Found ${channels.length} ${channelType} channel(s)`);

  //     // Filter in JavaScript instead of MongoDB nested query
  //     let result = null;

  //     if (channelType === 'instagram') {
  //         result = channels.find(ch =>
  //             ch.customFields?.business_account_id === identifiers.instagram_business_account_id
  //         );

  //         if (!result) {
  //             console.log('❌ No match found. Available Instagram channels:');
  //             channels.forEach(ch => {
  //                 console.log(`   - ${ch.name}: business_account_id = ${ch.customFields?.business_account_id}`);
  //             });
  //         }
  //     } else if (channelType === 'whatsapp') {
  //         result = channels.find(ch =>
  //             ch.customFields?.phone_number_id === identifiers.phone_number_id
  //         );
  //     } else if (channelType === 'facebook') {
  //         result = channels.find(ch =>
  //             ch.customFields?.page_id === identifiers.page_id
  //         );
  //     }

  //     if (result) {
  //         console.log('✅ Channel found:', result.name, `(${result.uuid})`);
  //     } else {
  //         console.log('❌ No matching channel found');
  //     }

  //     return result;
  // }

  /**
   * Agent accepts conversation
   * Creates an entry in omnichannel_sync to assign the conversation to the agent
   */
  async acceptConversation(params: any) {
    try {
      const {
        channel_type,
        contact_identifier,
        user_uuid,
        tenant_uuid,
        channel_uuid,
        channel_identifiers,
        browserToken,
      } = params;

      console.log(
        `👤 Agent accepting conversation: ${contact_identifier} on ${channel_type}`
      );

      // Check if conversation already assigned
      const existing = await this.omnichannel_sync.findOne({
        channel_type,
        contact_identifier,
        status: "active",
      });

      if (existing && existing.user_uuid && existing.user_uuid !== user_uuid) {
        // Already assigned to another agent
        return this.commonDbFn.sendResponseWithMessage(
          HttpStatus.CONFLICT,
          "Conversation already assigned to another agent"
        );
      }

      // Create or update sync entry
      const syncDoc = {
        channel_type,
        channel_uuid,
        channel_identifiers,
        contact_identifier,
        user_uuid,
        tenant_uuid,
        browserToken,
        platform: "web",
        status: "active",
        last_message_at: new Date(),

        // Backward compatibility fields
        ...(channel_type === "whatsapp" && {
          phone_number_id: channel_identifiers?.phone_number_id,
          from_number: contact_identifier,
        }),
      };

      const result = await this.omnichannel_sync.updateOne(
        {
          channel_type,
          contact_identifier,
          tenant_uuid,
        },
        {
          $set: syncDoc,
        },
        { upsert: true }
      );

      // Update all messages from this contact to assign to this agent
      await this.omnichannel_message.updateMany(
        {
          channel_type,
          from_number: contact_identifier,
          tenant_uuid,
        },
        {
          $set: {
            user_uuid,
            is_unread: false,
            unread_message: "0",
            read_at: new Date(),
          },
        }
      );

      console.log(
        `✅ Conversation accepted and assigned to agent: ${user_uuid}`
      );

      // Emit to other agents to remove from their unread list
      this.socketService.server.emit("omnichannel_conversation_accepted", {
        channel_type,
        contact_identifier,
        assigned_to: user_uuid,
      });

      return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, {
        success: true,
        message: "Conversation accepted",
      });
    } catch (error) {
      console.error("Error accepting conversation:", error);
      return this.commonDbFn.sendResponseWithMessage(
        HttpStatus.INTERNAL_SERVER_ERROR,
        "Failed to accept conversation"
      );
    }
  }
}
