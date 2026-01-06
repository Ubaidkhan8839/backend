import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { OmnichannelmessageService } from '../services/omnichannelmessage.service';
import { SendMessageDto, GetMessagesDto, MarkAsReadDto } from '../dto/omnichannelmessage.dto';
import { postDecoraters, getDecoraters } from "src/swagger/swagger_decoraters";

@Controller("omnichannelmessage")
@ApiTags("OmnichannelMessage")
export class OmnichannelmessageController {
    constructor(private readonly omnichannelmessage: OmnichannelmessageService) { }

    /**
     * Send message to Instagram/Facebook/WhatsApp user
     * Agent replies to customer
     */
    @Post('/send')
    @postDecoraters("Message sent successfully", "Send message to customer")
    async sendMessage(@Body() body: SendMessageDto) {
        console.log('📤 Send message request:', body);
        return this.omnichannelmessage.sendMessage(body);
    }

    /**
     * Get conversation messages
     * Retrieve all messages for a specific conversation
     */
    @Post('messages')
    @postDecoraters("Messages retrieved successfully", "Get conversation messages")
    async getMessages(@Body() body: GetMessagesDto) {
        console.log('📖 Get messages request:', body);
        return this.omnichannelmessage.getMessages(body);
    }

    /**
     * Mark messages as read
     * Mark all unread messages from a contact as read
     */
    @Post('mark-read')
    @postDecoraters("Messages marked as read", "Mark messages as read")
    async markAsRead(@Body() body: MarkAsReadDto) {
        console.log('✅ Mark as read request:', body);
        return this.omnichannelmessage.markAsRead(body);
    }
}
