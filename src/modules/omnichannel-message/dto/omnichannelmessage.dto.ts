import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsEnum } from 'class-validator';

export class SendMessageDto {
    @ApiProperty({
        description: 'Channel type',
        example: 'instagram',
        enum: ['instagram', 'facebook', 'whatsapp', 'webchat'],
    })
    @IsString()
    @IsNotEmpty()
    @IsEnum(['instagram', 'facebook', 'whatsapp', 'webchat'])
    channel_type: string;

    @ApiProperty({
        description: 'Recipient identifier (IGID for Instagram, phone for WhatsApp)',
        example: '1332239361699779',
    })
    @IsString()
    @IsNotEmpty()
    to: string;

    @ApiProperty({
        description: 'Message text content',
        example: 'Hello! How can I help you today?',
        required: false,
    })
    @IsString()
    @IsOptional()
    text_content?: string;

    @ApiProperty({
        description: 'Agent UUID sending the message',
        example: 'a1b2c3d4-5678-90ab-cdef-1234567890ab',
    })
    @IsString()
    @IsNotEmpty()
    user_uuid: string;

    @ApiProperty({
        description: 'Tenant UUID',
        example: '27962aa5-8738-4ebe-9add-70b1001e2f5a',
    })
    @IsString()
    @IsNotEmpty()
    tenant_uuid: string;

    @ApiProperty({
        description: 'Messaging channel UUID',
        example: '9e7ef78c-e152-47bf-863d-966441901dbb',
    })
    @IsString()
    @IsNotEmpty()
    channel_uuid: string;

    @ApiProperty({
        description: 'Media URL (for sending images, videos, etc.)',
        example: 'https://example.com/image.jpg',
        required: false,
    })
    @IsString()
    @IsOptional()
    media_url?: string;

    @ApiProperty({
        description: 'Media type',
        example: 'image',
        enum: ['image', 'video', 'audio', 'file'],
        required: false,
    })
    @IsString()
    @IsOptional()
    @IsEnum(['image', 'video', 'audio', 'file'])
    media_type?: string;
}

export class GetMessagesDto {
    @ApiProperty({
        description: 'Channel type',
        example: 'instagram',
    })
    @IsString()
    @IsNotEmpty()
    channel_type: string;

    @ApiProperty({
        description: 'Contact identifier (IGID for Instagram)',
        example: '1332239361699779',
    })
    @IsString()
    @IsNotEmpty()
    contact_identifier: string;

    @ApiProperty({
        description: 'Tenant UUID',
        example: '27962aa5-8738-4ebe-9add-70b1001e2f5a',
    })
    @IsString()
    @IsNotEmpty()
    tenant_uuid: string;

    @ApiProperty({
        description: 'Agent UUID (optional - filter by agent)',
        example: 'a1b2c3d4-5678-90ab-cdef-1234567890ab',
        required: false,
    })
    @IsString()
    @IsOptional()
    user_uuid?: string;

    @ApiProperty({
        description: 'Number of messages to return',
        example: 50,
        required: false,
    })
    @IsOptional()
    limit?: number;

    @ApiProperty({
        description: 'Number of messages to skip (for pagination)',
        example: 0,
        required: false,
    })
    @IsOptional()
    skip?: number;
}

export class MarkAsReadDto {
    @ApiProperty({
        description: 'Channel type',
        example: 'instagram',
    })
    @IsString()
    @IsNotEmpty()
    channel_type: string;

    @ApiProperty({
        description: 'Contact identifier (IGID for Instagram)',
        example: '1332239361699779',
    })
    @IsString()
    @IsNotEmpty()
    contact_identifier: string;

    @ApiProperty({
        description: 'Agent UUID',
        example: 'a1b2c3d4-5678-90ab-cdef-1234567890ab',
    })
    @IsString()
    @IsNotEmpty()
    user_uuid: string;

    @ApiProperty({
        description: 'Tenant UUID',
        example: '27962aa5-8738-4ebe-9add-70b1001e2f5a',
    })
    @IsString()
    @IsNotEmpty()
    tenant_uuid: string;
}