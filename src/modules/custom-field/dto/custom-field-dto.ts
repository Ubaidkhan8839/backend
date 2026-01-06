import { ApiProperty } from "@nestjs/swagger";
import { IsUUID,IsIn, IsOptional, IsNumberString, IsString, ValidateIf, Matches } from "class-validator";

export class CustomFieldDto {

     @ApiProperty()
     @IsNumberString()
     field_rank: string


     @ApiProperty()
     @IsString()
     field_label: string


     @ApiProperty()
     @IsString()
     field_name: string

     @ApiProperty()
     @IsString()
     field_placeholder: string

     @ApiProperty( { description: "0-Text | 1-Area | 2-Select | 3-MultiSelect | 4-Radio | 5-CheckBox | 6-Date | 7-Time" } )
     @IsNumberString()
     field_type: string

     @ApiProperty()
     @IsOptional()
     @IsString()
     field_options: string



     @ApiProperty()
     @IsUUID()
     lead_group_uuid: string

     @ApiProperty()
     @IsUUID()
     tenant_uuid: string

     @ApiProperty({description : "0 - Yes | 1 - No" , default : "0"})
     @IsString()
     @IsIn(["0","1"])
     required : string


}

