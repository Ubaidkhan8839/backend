import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import { OmnichannelmessageDocument, OmnichannelmessageSchema } from "../schema/omnichannelmessage.schema";
import { OmnichannelsyncDocument, OmnichannelsyncSchema } from "../../omnichannel-sync/schema/omnichannelsync.schema";
import { MessagingChannelDocument, MessagingChannelSchema } from "../../messaging-channel/schema/messaging-channel.schema";
import { SocketService } from "../../websockets/websockets.gateway";
import { InstagramProviderService } from "../../omnichannel-sync/providers/instagram-provider.service";
import { IChannelProvider } from "../../omnichannel-sync/providers/channel-provider.interface";

@Injectable()
export class OmnichannelmessageService {
    private providers: Map<string, IChannelProvider> = new Map();

    constructor(
        @InjectModel(OmnichannelmessageSchema.name)
        private readonly omnichannel_message: Model<OmnichannelmessageDocument>,
        @InjectModel(OmnichannelsyncSchema.name)
        private readonly omnichannel_sync: Model<OmnichannelsyncDocument>,
        @InjectModel(MessagingChannelSchema.name)
        private readonly messaging_channel: Model<MessagingChannelDocument>,
        private readonly instagramProvider: InstagramProviderService,
        private readonly socketService: SocketService,
        private readonly commonDbFn: CommonDBFunctions
    ) {
        // Register channel providers
        this.providers.set('instagram', this.instagramProvider);
        // Future: this.providers.set('facebook', this.facebookProvider);
    }

    /**
     * Send message to Instagram user
     * @param params - Message parameters
     */
    async sendMessage(params: any) {
        try {
            const {
                channel_type,
                to, // contact_identifier (IGID for Instagram)
                text_content,
                user_uuid,
                tenant_uuid,
                channel_uuid,
                media_url,
                media_type, // 'image', 'video', 'audio', 'file'
            } = params;

            console.log(`📤 Sending ${channel_type} message to ${to}`);

            // Step 1: Get channel configuration
            const channel = await this.messaging_channel.findOne({
                uuid: channel_uuid,
                tenant_uuid,
            }).lean();

            if (!channel) {
                console.error('❌ Channel not found:', channel_uuid);
                return this.commonDbFn.sendResponseWithMessage(
                    HttpStatus.NOT_FOUND,
                    'Channel not found'
                );
            }

            console.log('✅ Channel found:', channel.name);

            // Step 2: Get channel provider
            const provider = this.providers.get(channel_type);
            if (!provider) {
                return this.commonDbFn.sendResponseWithMessage(
                    HttpStatus.BAD_REQUEST,
                    `Unsupported channel type: ${channel_type}`
                );
            }

            // Step 3: Prepare credentials
            const credentials = {
                token: channel.customFields?.token,
                business_account_id: channel.customFields?.business_account_id,
                page_id: channel.customFields?.instagram_page_id,
            };

            if (!credentials.token || !credentials.business_account_id) {
                console.error('❌ Missing credentials:', credentials);
                return this.commonDbFn.sendResponseWithMessage(
                    HttpStatus.BAD_REQUEST,
                    'Channel credentials missing'
                );
            }

            // Step 4: Send message via provider
            let sendResult;

            if (media_url && media_type) {
                // Send media message
                console.log('📸 Sending media message:', media_type);
                sendResult = await provider.sendMediaMessage?.(
                    to,
                    { type: media_type, url: media_url },
                    credentials
                );
            } else {
                // Send text message
                console.log('💬 Sending text message');
                sendResult = await provider.sendTextMessage(to, text_content, credentials);
            }

            // Step 5: Check result
            if (!sendResult || !sendResult.success) {
                console.error('❌ Failed to send message:', sendResult?.error);
                return this.commonDbFn.sendResponseWithMessage(
                    HttpStatus.INTERNAL_SERVER_ERROR,
                    sendResult?.error || 'Failed to send message'
                );
            }

            console.log('✅ Message sent successfully:', sendResult.provider_message_id);

            // Step 6: Save sent message to database
            const messageDoc = {
                // Channel info
                channel_type,
                channel_uuid,
                messaging_channel_uuid: channel_uuid,

                // Provider message ID
                provider_message_id: sendResult.provider_message_id,

                // Channel identifiers
                channel_identifiers: {
                    instagram_business_account_id: credentials.business_account_id,
                    sender_igid: credentials.business_account_id, // Business account sends
                    recipient_igid: to, // User receives
                },

                // Participants
                from_number: credentials.business_account_id, // We're sending
                to: to, // User receives

                // Content
                direction: 'outbound',
                text_content: text_content || '',
                text_type: media_type || 'text',
                message_type: '0', // "0" = sent (backward compatibility)

                // Media
                ...(media_url && {
                    media_url,
                    attachments: [{
                        type: media_type,
                        url: media_url,
                    }],
                }),

                // Status
                status: 'sent',
                notification_type: '0', // sent

                // Metadata
                timestamp: new Date(),
                raw_payload: sendResult,

                // User & Tenant
                user_uuid,
                tenant_uuid,

                // Unread (sent messages are not unread)
                is_unread: false,
                unread_message: '0',
            };

            // Save to database
            await this.omnichannel_message.create(messageDoc);

            console.log('✅ Message saved to database');

            // Step 7: Update last_message_at in sync
            await this.omnichannel_sync.updateOne(
                {
                    channel_type,
                    contact_identifier: to,
                    tenant_uuid,
                },
                {
                    $set: {
                        last_message_at: new Date(),
                    },
                }
            );

            // Step 8: Emit via WebSocket (so UI updates in real-time)
            this.socketService.server.emit(`user:${user_uuid}`, {
                event: 'omnichannel_message_sent',
                channel_type,
                to,
                text_content,
                message_id: sendResult.provider_message_id,
                timestamp: new Date(),
            });

            console.log('✅ Message send complete');

            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, {
                success: true,
                message: 'Message sent successfully',
                provider_message_id: sendResult.provider_message_id,
            });
        } catch (error) {
            console.error('❌ Error sending message:', error);
            return this.commonDbFn.sendResponseWithMessage(
                HttpStatus.INTERNAL_SERVER_ERROR,
                error.message || 'Failed to send message'
            );
        }
    }

    /**
     * Get conversation messages
     * @param params - Query parameters
     */
    async getMessages(params: any) {
        try {
            const {
                channel_type,
                contact_identifier,
                tenant_uuid,
                user_uuid,
                limit = 50,
                skip = 0,
            } = params;

            console.log(`📖 Getting messages for ${channel_type}:${contact_identifier}`);

            // Build query
            const query: any = {
                channel_type,
                tenant_uuid,
            };

            // Messages where contact is sender OR receiver
            query.$or = [
                { from_number: contact_identifier }, // Messages from contact
                { to: contact_identifier }, // Messages to contact
            ];

            // If user_uuid provided, filter by assigned agent
            if (user_uuid) {
                query.user_uuid = user_uuid;
            }

            // Get messages
            const messages = await this.omnichannel_message
                .find(query)
                .sort({ timestamp: -1 })
                .limit(Number(limit))
                .skip(Number(skip))
                .lean();

            console.log(`✅ Found ${messages.length} messages`);

            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, {
                success: true,
                messages: messages.reverse(), // Oldest first
                count: messages.length,
            });
        } catch (error) {
            console.error('❌ Error getting messages:', error);
            return this.commonDbFn.sendResponseWithMessage(
                HttpStatus.INTERNAL_SERVER_ERROR,
                'Failed to get messages'
            );
        }
    }

    /**
     * Mark messages as read
     * @param params - Query parameters
     */
    async markAsRead(params: any) {
        try {
            const { channel_type, contact_identifier, user_uuid, tenant_uuid } = params;

            console.log(`✅ Marking messages as read for ${contact_identifier}`);

            await this.omnichannel_message.updateMany(
                {
                    channel_type,
                    from_number: contact_identifier,
                    user_uuid,
                    tenant_uuid,
                    is_unread: true,
                },
                {
                    $set: {
                        is_unread: false,
                        unread_message: '0',
                        read_at: new Date(),
                    },
                }
            );

            console.log('✅ Messages marked as read');

            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, {
                success: true,
                message: 'Messages marked as read',
            });
        } catch (error) {
            console.error('❌ Error marking as read:', error);
            return this.commonDbFn.sendResponseWithMessage(
                HttpStatus.INTERNAL_SERVER_ERROR,
                'Failed to mark as read'
            );
        }
    }
}