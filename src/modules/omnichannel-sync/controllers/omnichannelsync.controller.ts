import { Body, Controller, Get, Post, Query, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Response } from "express";
import { Public } from "src/global_constant";
import { OmnichannelsyncService } from "../services/omnichannelsync.service";
import { postDecoraters } from "src/swagger/swagger_decoraters";

@Controller("omnichannelsync")
@ApiTags("OmnichannelSync")
export class OmnichannelsyncController {
  constructor(private readonly omnichannelsync: OmnichannelsyncService) {}

  /**
   * ========================================
   * INSTAGRAM WEBHOOK ENDPOINTS
   * ========================================
   */

  /**
   * Instagram Webhook Verification (GET)
   * Facebook/Instagram requires webhook verification via GET request
   */
  @Public()
  @Get("instagram")
  verifyInstagramWebhook(
    @Query("hub.mode") mode: string,
    @Query("hub.verify_token") token: string,
    @Query("hub.challenge") challenge: string,
    @Res() res: Response
  ) {
    console.log("📞 Instagram webhook verification:", { mode, token });

    const VERIFY_TOKEN = process.env.INSTAGRAM_VERIFY_TOKEN || "test";

    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      console.log(
        "✅ Instagram webhook verified! Sending challenge:",
        challenge
      );
      res.status(200).type("text/plain").send(challenge);
      return;
    }

    console.log("❌ Instagram webhook verification failed");
    res.status(403).send("Forbidden");
  }

  /**
   * Instagram Webhook Receiver (POST)
   * Receives all Instagram messages and events
   */
  @Public()
  @Post("instagram")
  async receiveInstagramWebhook(@Body() body: any, @Res() res: Response) {
    console.log(
      "📨 Received Instagram webhook:",body
    );
    console.log(JSON.stringify(body )   );

    try {
      // Process webhook asynchronously
      setImmediate(async () => {
        await this.omnichannelsync.handleWebhook("instagram", body);
      });

      // Immediately acknowledge receipt to Instagram (required)
      res.status(200).send("EVENT_RECEIVED");
    } catch (error) {
      console.error("❌ Error processing Instagram webhook:", error);
      res.status(200).send("EVENT_RECEIVED"); // Still acknowledge to prevent retries
    }
  }

  /**
   * ========================================
   * AGENT CONVERSATION ACCEPTANCE
   * ========================================
   */

  /**
   * Agent accepts a conversation
   * Creates entry in omnichannel_sync to assign conversation to agent
   */
  @Post("accept")
  @postDecoraters("Conversation accepted successfully", "Accept a conversation")
  async acceptConversation(@Body() body: any) {
    console.log("👤 Agent accepting conversation:", body);
    return this.omnichannelsync.acceptConversation(body);
  }

  /**
   * ========================================
   * FUTURE: FACEBOOK WEBHOOK ENDPOINTS
   * ========================================
   */

  // @Public()
  // @Get('facebook')
  // verifyFacebookWebhook(
  //     @Query('hub.mode') mode: string,
  //     @Query('hub.verify_token') token: string,
  //     @Query('hub.challenge') challenge: string,
  //     @Res() res: Response,
  // ) {
  //     // Similar to Instagram verification
  // }

  // @Public()
  // @Post('facebook')
  // async receiveFacebookWebhook(@Body() body: any, @Res() res: Response) {
  //     // Similar to Instagram webhook receiver
  // }
}
