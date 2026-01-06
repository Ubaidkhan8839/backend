import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { OutboundCampaignDocument, OutboundCampaignSchema } from "../schema/outbound-campaign.schema";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import { CreateOutboundCampaignDto } from "../dto/create-outbound-campaign.dto";
import { LeadGroupDocument, LeadGroupSchema } from "src/modules/lead-group/schema/lead-group.schema";
import { DispositionDocument, DispositionSchema } from "src/modules/disposition/schema/disposition.schema";
import { OutboundCampaignDispositionDto } from "../dto/outbound-campaign-disposition";
import { OutboundCampaignDispositionDocument, OutboundCampaignDispositionSchema } from "../schema/outbound-campaign-disposition.schema";
import { OutboundCampaignDialableStatusDto } from "../dto/outbound-campaign-dialable-status.dto";
import { deleteMethod, putMethod } from "src/global_constant";
import { OutboundCampaignDialableDocument, OutboundCampaignDialableStatus } from "../schema/outbound-campaign-dialable-status";
import { LeadManagementDocument, LeadManagementSchema } from "src/modules/lead-management/schema/lead-management.schema";
import { LeadsInQueueDocument, LeadsInQueueSchema } from "src/modules/lead-management/schema/leads-in-queue.schema";
import { ResetLeadDto } from "../dto/reset-lead.dto";
import { VoiceBroadcastDocument, VoiceBroadcastSchema } from "src/modules/voice-broadcast/schema/voice-broadcast.schema";
import { log } from "handlebars/runtime";
import { TenantDocument, TenantSchema } from "src/modules/tenant/schema/tenant.schema";

@Injectable()

export class OutboundCampaignService {

    /*
    @Usage              : To load outbound campaign schema and other libraries
    @Param @InjectModel : It will load outbound campaign schema
    @Param commonDbFn   : To use commonly created mongoDB functions
    @return Object      : [outbound_campaign,commonDbFn]
    */

    constructor(
        @InjectModel(OutboundCampaignSchema.name) private readonly outbound_campaign: Model<OutboundCampaignDocument>,
        @InjectModel(LeadGroupSchema.name) private readonly lead_group: Model<LeadGroupDocument>,
        @InjectModel(DispositionSchema.name) private readonly disposition: Model<DispositionDocument>,
        @InjectModel(LeadManagementSchema.name) private readonly lead_management: Model<LeadManagementDocument>,
        @InjectModel(OutboundCampaignDispositionSchema.name) private readonly outbound_campaign_disposition: Model<OutboundCampaignDispositionDocument>,
        @InjectModel(OutboundCampaignDialableStatus.name) private readonly outbound_campaign_diallable_status: Model<OutboundCampaignDialableDocument>,
        @InjectModel(LeadsInQueueSchema.name) private readonly leads_in_queue: Model<LeadsInQueueDocument>,
        @InjectModel(VoiceBroadcastSchema.name) private readonly voice_broadcast: Model<VoiceBroadcastDocument>,
        @InjectModel(TenantSchema.name) private readonly tenant: Model<TenantDocument>,
        private readonly commonDbFn: CommonDBFunctions
    ) { }

    /*
    @Usage                           : First it will check whether given name exist or not , if not then new outbound campaign will be created else it will throw error
    @Param createOutboundCampaignDto : Request paramter that we set into dto
    @return Object                   : Success / Error
    */

    async create(createOutboundCampaignDto: CreateOutboundCampaignDto) {
        const { name, tenant_uuid, role } = createOutboundCampaignDto;
        let where = [{ name }, { tenant_uuid }];
        createOutboundCampaignDto.campaign_type = "0";
        createOutboundCampaignDto.created_flag = role == "tenant" ? "1" : "2";
        try {
            let logMessages = {
                logErrorMsg: "Outbound campaign already exist \n",
                logSuccessMsg: "Outbound campaign created successfully \n"
            }
            //  let disposition_uuid : any = await this.disposition.findOne({ name : "NEW" }, { disposition_uuid: 1, _id: 0 }).exec();
            // disposition_uuid = disposition_uuid?.disposition_uuid != null ? disposition_uuid?.disposition_uuid : "";
            let response = await this.commonDbFn.findAndInsert(this.outbound_campaign, where, createOutboundCampaignDto, JSON.stringify(logMessages), "and", true);
            if (response.statusCode == 409) { return response; }

            let disposition_uuid: any = await this.disposition.findOne({ name: "NEW" }, { disposition_uuid: 1, _id: 0 }).exec();
            disposition_uuid = disposition_uuid?.disposition_uuid != null ? disposition_uuid?.disposition_uuid : "";

            let insertedUUID = response?.message?.uuid;

            let obj = { disposition_uuid, outbound_campaign_uuid: insertedUUID, tenant_uuid };
            let result = new this.outbound_campaign_diallable_status(obj);
            result = await result.save();
            Logger.debug(`Disposition with NEW created`);
            delete response.message;
            return response;

        } catch (error) {
            Logger.error(`Error in creating outbound campaign`, error.message);
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, "Error in creating outbound campaign");
        }
    }

    /*
    @Usage             : To get records based on limit,page,search
    @Param queryParams : It will contain page(default=1),limit(default=10),search
    @return Object     : Array of an object with total count of outbound campaign with data
    */

    async findAll(queryParams) {
        let searchFields = ["name"];
        let populateFields = [{ path: "outgoing_rule", select: "name" }];
        return this.commonDbFn.findAllWithPagination(this.outbound_campaign, queryParams, searchFields, populateFields);
    }

    /*
    @Usage          : To get single outbound campaign record based on uuid
    @Param uuid     : Search outbound campaign by uuid
    @return Object  : Result of outbound campaign
    */

    async findOne(uuid: string) {
        let logMessages = {
            logErrorMsg: `Outbound campaign not found by uuid : ${uuid} \n`,
            logSuccessMsg: `Outbound campaign success fetched by uuid : ${uuid} \n`
        }
        return this.commonDbFn.findOne(this.outbound_campaign, uuid, JSON.stringify(logMessages));
    }

    /*
    @Usage                     : Check name which comes in request for update already exist or not, if not it will update else it will throw error
    @Param uuid                : Update user role by uuid
    @Param updateTenantDto     : Request parameters for update
    @return Object             : Success / Error
    */

    async update(uuid: string, createOutboundCampaignDto: CreateOutboundCampaignDto) {
        const { name, tenant_uuid, role } = createOutboundCampaignDto;
        const getOutboundCampaign = await this.outbound_campaign.findOne({ uuid }).exec();
        if (getOutboundCampaign?.name != name) {
            const checkOutboundCampaignExist = await this.outbound_campaign.find({ $and: [{ name }, { tenant_uuid }] }).count().exec();
            if (checkOutboundCampaignExist > 0) {
                Logger.error("Outbound campaign already exist \n", putMethod);
                return this.commonDbFn.sendResponseWithMessage(HttpStatus.CONFLICT, `Outbound campaign already exist`);
            }
        }
        let logMessages = {
            logErrorMsg: `Outbound campaign not found by uuid : ${uuid} \n`,
            logSuccessMsg: `Outbound campaign updated successfully by uuid : ${uuid} \n`
        }
        createOutboundCampaignDto.campaign_type = "0";
        createOutboundCampaignDto.created_flag = role == "tenant" ? "1" : "2";
        return this.commonDbFn.update(this.outbound_campaign, uuid, createOutboundCampaignDto, JSON.stringify(logMessages));
    }

    /*
    @Usage              : To search outbound campaign using advanced search
    @Param searchParams : Contains search paramaters
    @return Object      : Array of an object with total count of outbound campaign with data
    */

    async advancedSearch(searchParams) {
        let populateFields = [{ path: "outgoing_rule", select: "name" }];
        return this.commonDbFn.advancedSearch(this.outbound_campaign, searchParams, populateFields);
    }

    /*
    @Usage         : To update status of Outbound campaign[Active/Inactive]
    @Param uuid    : uuid of outbound campaign
    @Param body    : Contains update body
    @return Object : Success / Error
    */

    async patch(uuid: string, body) {
        let logMessages = {
            logErrorMsg: `Outbound campaign not found by uuid : ${uuid} \n`,
            logSuccessMsg: `Outbound campaign status updated successfully by uuid : ${uuid} \n`
        }
        return this.commonDbFn.update(this.outbound_campaign, uuid, body, JSON.stringify(logMessages));
    }

    /*
    @Usage         : Delete single or multiple outbound campaign using uuid
    @Param uuid    : To delete single outbound campaign pass one uuid , for multiple pass comma separated uuids without space
    @return Object : Success / Error
    */

    async remove(uuid: string) {
        let logMessages = {
            logErrorMsg: `Outbound campaign not exist by uuid : ${uuid} \n`,
            logSuccessMsg: `Outbound campaign deleted successfully by uuid : ${uuid} \n`
        }
        return this.commonDbFn.delete(this.outbound_campaign, { uuid }, JSON.stringify(logMessages));
    }

    /*
    @Usage                  : Get lead group based on outbound campaign uuid
    @Param campaign_uuid    : Campaign uuid
    @return Object          : Success / Error
    */

    async getLeads(queryParams, campaign_uuid: string) {
        let checkRole: any = {}, result, totalCount = 0, leadTabData: any;;
        const perPage = Number(queryParams.limit) || 10;
        const currentPage = Number(queryParams.page) || 1;
        const skip = perPage * (currentPage - 1);

        //Check role type
        let { role, tenant_uuid } = queryParams;
        if (role == "tenant" || role == "manager") {
            checkRole = { campaign_uuid, tenant_uuid };
        }

        Logger.debug(`Fetching data from role : ${role} with ${JSON.stringify(checkRole)}`);

        result = await this.lead_group.find({ $and: [checkRole] }, { uuid: 1, _id: 0, name: 1, status: 1 }).limit(perPage).skip(skip).sort({ _id: -1 }).exec();

        //Do query for count only when result greater than 0
        if (result.length > 0) {
            totalCount = await this.lead_group.find({ $and: [checkRole] }).count().exec();
            //Get total count & queue count for each lead group
            leadTabData = await this.getTotalAndQueueCountFromLeadGroup(result);
        } else {
            leadTabData = [];
        }


        return this.commonDbFn.sendResponseWithCount(result.length == 0 ? HttpStatus.NOT_FOUND : HttpStatus.OK, leadTabData, totalCount);
    }

    /*
    @Usage                  : Get lead group based on outbound campaign uuid
    @Param campaign_uuid    : Campaign uuid
    @return Object          : Success / Error
    */

    // async getDispositions(tenant_uuid: string, outbound_campaign_uuid: string, type = "") {
    //     let result;
    //     if (type == "campaign") {
    //         result = await this.outbound_campaign_disposition.find({ outbound_campaign_uuid }, { name: 1, _id: 0, outbound_campaign_disposition_uuid: 1, code: 1 }).sort({ _id: -1 }).exec();
    //     } else {

    //         let disposition = await this.disposition.find({
    //             $and: [
    //                 { level: 0 },
    //                 {
    //                     $or: [
    //                         { tenant_uuid: tenant_uuid },
    //                         { created_flag: "0" },
    //                         { campaign_uuid: outbound_campaign_uuid }
    //                     ]
    //                 }
    //             ]
    //         }, {
    //             name: 1,
    //             _id: 0,
    //             disposition_uuid: 1,
    //             code: 1
    //         }).sort({ _id: -1 }).exec();


    //         let campaignDisposition = await this.outbound_campaign_disposition.find({ outbound_campaign_uuid }, { name: 1, _id: 0, outbound_campaign_disposition_uuid: 1, code: 1 }).sort({ _id: -1 }).exec();
    //         return [...disposition, ...campaignDisposition];
    //     }
    //     return result;
    // }

    async getDispositions(tenant_uuid: string, outbound_campaign_uuid: string, type = "") {
        let result, tenant_details;

        tenant_details = await this.tenant.findOne({ uuid: tenant_uuid }).exec();
        // console.log("tenaaaaaaaaaaaa",tenant_details);
        // If only campaign-specific dispositions are needed
        if (type === "campaign") {
            result = await this.outbound_campaign_disposition.find(
                { outbound_campaign_uuid },
                { name: 1, _id: 0, outbound_campaign_disposition_uuid: 1, code: 1 }
            ).sort({ _id: -1 }).exec();

            return result;
        }

        // Recursive function to get all children
        const getChildren = async (parentId: string): Promise<any[]> => {
            const children = await this.disposition.find(
                {
                    $and: [
                        { parent_disposition: parentId },
                        {
                            $or: [
                                { created_flag: "0" },
                                {
                                    $and: [
                                        { created_flag: { $ne: "0" } },
                                        { campaign_uuid: outbound_campaign_uuid },
                                        { tenant_uuid }
                                    ]
                                }
                            ]
                        }
                    ]
                },
                {
                    name: 1,
                    _id: 0,
                    disposition_uuid: 1,
                    code: 1,
                    callback: 1,
                    has_children: 1
                }
            ).sort({ _id: -1 }).lean();

            for (const child of children) {
                if (child.has_children) {
                    (child as any).children = await getChildren((child as any).disposition_uuid);
                }
            }

            return children;
        };


        // Get top-level dispositions
        let disposition;
        if (tenant_details?.system_disposition === "1") {
            disposition = await this.disposition.find({
                $and: [
                    { level: 0 },
                    {tenant_uuid: tenant_uuid},
                    {
                        $or: [
                            { created_flag: "0" },
                            {
                                $and: [
                                    { created_flag: { $ne: "0" } },
                                    { campaign_uuid: outbound_campaign_uuid },
                                    { tenant_uuid }
                                ]
                            }
                        ]
                    }
                ]
            }, {
                name: 1,
                _id: 0,
                disposition_uuid: 1,
                code: 1,
                callback: 1,
                has_children: 1
            }).sort({ _id: -1 }).lean();
        }
        else {
            disposition = await this.disposition.find({
                $and: [
                    { level: 0 },
                    {
                        $or: [
                            { created_flag: "0" },
                            {
                                $and: [
                                    { created_flag: { $ne: "0" } },
                                    { campaign_uuid: outbound_campaign_uuid },
                                    { tenant_uuid }
                                ]
                            }
                        ]
                    }
                ]
            }, {
                name: 1,
                _id: 0,
                disposition_uuid: 1,
                code: 1,
                callback: 1,
                has_children: 1
            }).sort({ _id: -1 }).lean();
        }


        // Deduplicate by disposition_uuid
        const uniqueDispositionMap = new Map();
        for (const d of disposition) {
            uniqueDispositionMap.set(d.disposition_uuid, d);
        }
        const dispositions = [...uniqueDispositionMap.values()];

        // Attach recursive children
        for (const d of dispositions) {
            if (d.has_children) {
                d.children = await getChildren(d.disposition_uuid);
            }
        }

        // Get campaign-specific dispositions
        const campaignDisposition = await this.outbound_campaign_disposition.find(
            { outbound_campaign_uuid },
            { name: 1, _id: 0, outbound_campaign_disposition_uuid: 1, code: 1 }
        ).sort({ _id: -1 }).lean();

        // console.log("dispositions", dispositions);

        // Final combined list
        return [...dispositions, ...campaignDisposition];
    }


    /*
    @Usage                         : Add disposition from outbound campaign
    @Param createDispositionDto    : Request paramter that we set into dto
    @return Object                 : Success / Error
    */

    async addDispositionFromCampaign(outboundCampaignDispositionDto: OutboundCampaignDispositionDto) {
        const { tenant_uuid, outbound_campaign_uuid, name } = outboundCampaignDispositionDto;
        let where = [{ tenant_uuid }, { outbound_campaign_uuid }, { name }];
        let logMessages = {
            logErrorMsg: "Disposition already exist \n",
            logSuccessMsg: "Disposition created successfully \n"
        }
        return this.commonDbFn.findAndInsert(this.outbound_campaign_disposition, where, outboundCampaignDispositionDto, JSON.stringify(logMessages), "and");
    }

    /*
    @Usage                         : Add dialable status from outbound campaign
    @Param createDispositionDto    : Request paramter that we set into dto
    @return Object                 : Success / Error
    */

    async addDialableStatusFromCampaign(outboundCampaignDialableStatusDto: OutboundCampaignDialableStatusDto) {
        const { disposition_uuid, tenant_uuid, outbound_campaign_disposition_uuid, outbound_campaign_uuid } = outboundCampaignDialableStatusDto;
        let logMessages = {
            logErrorMsg: "Disposition already exist \n",
            logSuccessMsg: "Disposition created successfully \n"
        }
        let where: any = [{ tenant_uuid }, { outbound_campaign_uuid }];
        // let orQuery = [];
        if (disposition_uuid != undefined) { where.push({ disposition_uuid }) }
        if (outbound_campaign_disposition_uuid != undefined) { where.push({ outbound_campaign_disposition_uuid }) }

        //  let where = { andQuery, orQuery };

        return this.commonDbFn.findAndInsert(this.outbound_campaign_diallable_status, where, outboundCampaignDialableStatusDto, JSON.stringify(logMessages), "and");
    }

    /*
    @Usage                : Fetch dialable status for outbound campaign
    @Param queryParams    : Logged in user info
    @return Object        : Success / Error
    */

    async findAllDialableStatus(queryParams) {
        const { campaign_uuid } = queryParams;
        let populateFields = [{ path: "disposition", select: "name code -_id" }, { path: "outbound_campaign_disposition", select: "name code -_id" }];
        let checkRole: any = {}, result, totalCount = 0;
        const perPage = Number(queryParams.limit) || 10;
        const currentPage = Number(queryParams.page) || 1;
        const skip = perPage * (currentPage - 1);

        //Check Role type
        let { role, tenant_uuid } = queryParams;

        //Get data based on role
        if (role == "tenant") {
            checkRole = { tenant_uuid, outbound_campaign_uuid: campaign_uuid };
        } else {
            if (campaign_uuid != undefined) {
                checkRole = { outbound_campaign_uuid: campaign_uuid };
            }
        }

        Logger.debug(`Fetching data from role : ${role} with ${JSON.stringify(checkRole)}`);

        result = await this.outbound_campaign_diallable_status.find({ $and: [checkRole] }, { uuid: 1, _id: 0, outbound_campaign_disposition_uuid: 1, disposition_uuid: 1 }).limit(perPage).skip(skip).populate(populateFields).sort({ _id: -1 }).exec();

        //Do query for count only when result greater than 0
        if (result.length > 0) {
            totalCount = await this.outbound_campaign_diallable_status.find({ $and: [checkRole] }).count().exec();
        }

        return this.commonDbFn.sendResponseWithCount(result.length == 0 ? HttpStatus.NOT_FOUND : HttpStatus.OK, result, totalCount);

    }

    /*
    @Usage               : Delete single or multiple dailable status campaign using uuid
    @Param  uuid         : To delete single dailable status pass one uuid , for multiple pass comma separated uuids without space
    @return Object       : Success / Error
    */

    async removeDailableStatus(uuid: string) {
        let logMessages = {
            logErrorMsg: `Dailable status not exist by uuid : ${uuid} \n`,
            logSuccessMsg: `Dailable status deleted successfully by uuid : ${uuid} \n`
        }
        return this.commonDbFn.delete(this.outbound_campaign_diallable_status, { uuid }, JSON.stringify(logMessages));
    }

    /*
    @Usage               : To get queue count and total count of leads for each lead group
    @Param  result       : Lead groups data
    @return Array        : Array to return to client
    */

    async getTotalAndQueueCountFromLeadGroup(result) {
        let finalArray = [], allData;
        let self = this;
        return new Promise(async function (resolve, reject) {
            allData = result.map(async (data) => {
                let obj = {
                    name: data.name,
                    totalCount: await self.lead_management.find({ $and: [{ lead_group_uuid: data.uuid }] }).count().exec(),
                    queueCount: await self.leads_in_queue.find({ $and: [{ lead_group_uuid: data.uuid }] }).count().exec(),
                    status: data.status,
                    uuid: data.uuid
                }
                finalArray.push(obj);
            });
            result = await Promise.all(allData);
            resolve(finalArray);
        });
    }

    /*
    @Usage         : To update status of Outbound campaign[Active/Inactive]
    @Param uuid    : uuid of outbound campaign
    @Param body    : Contains update body
    @return Object : Success / Error
    */

    async resetLeads(resetLeadDto: ResetLeadDto) {
        const { lead_group_uuid, campaign_uuid, tenant_uuid } = resetLeadDto;

        //Check lead group status
        let leadGroupStatus = await this.lead_group.find({ uuid: lead_group_uuid, tenant_uuid, status: "0" }).count().exec();
        if (leadGroupStatus == 0) {
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, `Please enable lead group status to perform reset leads`);
        }

        let logMessages = {
            logErrorMsg: `Lead group not found by uuid : ${lead_group_uuid} with campaign ${campaign_uuid} \n`,
            logSuccessMsg: `Lead group reset successfully by uuid : ${lead_group_uuid} with campaign ${campaign_uuid} \n`
        }

        let result: any = await this.leads_in_queue.deleteMany({ $and: [{ lead_group_uuid }, { campaign_uuid }, { tenant_uuid }] }).exec();
        if (result.deletedCount == 0 && result.deletedCount == 0) {
            Logger.error(`${logMessages.logErrorMsg} \n`);
        } else {
            Logger.debug("Leads deleted successfully from queue , on action of reset lead \n");
        }
        //Add all leads in queue if it exist in outbound_campaign_dialable_status collection
        try {
            let getAllCampaignDialable = await this.outbound_campaign_diallable_status.find({ outbound_campaign_uuid: campaign_uuid }, { disposition_uuid: 1, outbound_campaign_disposition_uuid: 1, _id: 0 }).exec();

            let leadStatusArr = [], lead_status;
            if (getAllCampaignDialable.length > 0) {
                getAllCampaignDialable.map((data) => {
                    lead_status = data.disposition_uuid == undefined ? data.outbound_campaign_disposition_uuid : data.disposition_uuid;
                    leadStatusArr.push(lead_status);
                });
            } else {
                Logger.warn(`No dialable found`);
            }
            //campaign_uuid removed from condition
            let allLeads: any = await this.lead_management.find({ lead_group_uuid, tenant_uuid, in_dnc: "1", campaign_uuid, lead_status: { $in: leadStatusArr } }).exec();
            //allLeads = await this.addAllLeadsInQueue(allLeads, tenant_uuid, campaign_uuid);

            result = await this.leads_in_queue.insertMany(allLeads, { ordered: false });
            await this.commonDbFn.leads_in_queue_count_update(this.leads_in_queue, this.outbound_campaign, campaign_uuid)
            Logger.debug("Added leads in queue , on action of reset lead \n");
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, `Lead group reset successfully`);
        } catch (error) {
            Logger.debug("Error in adding lead in queue", error.message);
            //return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, `Lead not found`);
        }
        //return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, `Lead group reset successfully`);
    }

    /*
    @Usage            : Delete single or multiple campaign disposition using uuid
    @Param  uuid      : To delete single campaign disposition pass one uuid , for multiple pass comma separated uuids without space
    @return Object    : Success / Error
    */

    async removeCampaignDisposition(uuid: string) {
        let logMessages = {
            logErrorMsg: `Campaign disposition not exist by uuid : ${uuid} \n`,
            logSuccessMsg: `Campaign disposition deleted successfully by uuid : ${uuid} \n`
        }
        let uuids = uuid.split(",");
        const result = await this.outbound_campaign_disposition.deleteMany({ outbound_campaign_disposition_uuid: { $in: uuids } }).exec();
        let deletedCount = { totalRecordDeleted: result.deletedCount }
        if (result.deletedCount == 0) {
            Logger.error(logMessages.logErrorMsg, deleteMethod);
            logMessages.logErrorMsg = logMessages.logErrorMsg.split("by")[0].trim();
            return this.commonDbFn.sendResponseWithCount(HttpStatus.NOT_FOUND, logMessages.logErrorMsg, deletedCount);
        }
        Logger.debug(logMessages.logSuccessMsg);
        logMessages.logSuccessMsg = logMessages.logSuccessMsg.split("by")[0].trim();
        return this.commonDbFn.sendResponseWithCount(HttpStatus.OK, logMessages.logSuccessMsg, deletedCount);
    }

    /*
    @Usage               : To add all leads in leads_in_queue collection for given lead group
    @Param  result       : Lead groups data
    @return Array        : Array to return to client
    */

    async addAllLeadsInQueue(result, tenant_uuid, campaign_uuid) {

        let leads = [], allData;
        let self = this;
        return new Promise(async function (resolve, reject) {
            allData = result.map(async (data) => {
                let result = await self.outbound_campaign_diallable_status.find({ $and: [{ $or: [{ tenant_uuid }, { outbound_campaign_uuid: campaign_uuid }] }, { $and: [{ outbound_campaign_uuid: campaign_uuid }, { $or: [{ disposition_uuid: data.lead_status }, { outbound_campaign_disposition_uuid: data.lead_status }] }] }] }).count().exec();
                if (result > 0) {
                    data.campaign_uuid = campaign_uuid;
                    data.lead_management_uuid = data.lead_management_uuid;
                    data.lead_sent = "1";
                    data.lead_group_uuid = data.lead_group_uuid;
                    leads.push(data);
                }
            });
            result = await Promise.all(allData);
            resolve(leads);
        });
    }


    /*
    @Usage               : To delete lead group from campaign
    @Param resetLeadDto  : Request DTO
    @return string       : Lead group deleted updated successfully from campaign
    */

    async updateLeadGroup(resetLeadDto: ResetLeadDto) {
        const { lead_group_uuid, tenant_uuid, campaign_uuid } = resetLeadDto;
        try {
            let response = await this.lead_group.updateOne({ uuid: lead_group_uuid, tenant_uuid, campaign_uuid }, { campaign_uuid: "" });
            let result = await this.leads_in_queue.deleteMany({ campaign_uuid, lead_group_uuid }).exec();
            if (result.deletedCount > 0) {
                Logger.debug(`Deleted leads with lead_group : ${lead_group_uuid} & campaign : ${campaign_uuid} == Total count : ${result.deletedCount}`);
            } else {
                Logger.error(`Unable to delete leads with lead_group : ${lead_group_uuid} & campaign : ${campaign_uuid} == Total count : ${result.deletedCount}`)
            }
            if (response.modifiedCount > 0) {
                return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, "Lead group deleted successfully from campaign");
            } else {
                return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, "Unable to delete lead group");
            }
        } catch (error) {
            Logger.error("Unable to delete lead group", error.message);
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, "Unable to delete lead group");
        }
    }

    /*
    @Usage               : To fetch list based on case from campaign
    @Param campaign_uuid : campaign_uuid
    @Param projection    : fileds need to fetch from DB
    @Param tenant_uuid   : uuid of tenant
    @return string       : List of feature based on case from campaign
    */

    async fetchList(campaign_uuid, projection, tenant_uuid) {
        let result: any = await this.outbound_campaign.findOne({ uuid: campaign_uuid, tenant_uuid }, projection).exec();
        let statusCode = result != null ? HttpStatus.OK : HttpStatus.NOT_FOUND;
        return this.commonDbFn.sendResponseWithMessage(statusCode, result);
    }

    /*
    @Usage               : To fetch outbound campaign & voice broadcast
    @Param queryParam    : request params
    @return Array        : Array contains outbound campaign & voice broadcast
    */

    async fetchOutboundAndVoiceBroadcastCampaign(queryParam) {
        try {
            const { tenant_uuid } = queryParam;
            let outboundCampaignResult = await this.outbound_campaign.find({ tenant_uuid }, { campaign_type: 1, uuid: 1, name: 1, status: 1, _id: 0 }).exec();
            let voiceBroadcastResult = await this.voice_broadcast.find({ tenant_uuid }, { campaign_type: 1, uuid: 1, name: 1, status: 1, _id: 0 }).exec();
            let finalResult = [...outboundCampaignResult, ...voiceBroadcastResult];
            let statusCode = finalResult.length > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND;
            return this.commonDbFn.sendResponseWithMessage(statusCode, finalResult);
        } catch (error) {
            Logger.error(`Error in fetching outbound campaign & voice broadcast`, error.message);
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.NOT_FOUND, `Unable to fetch list`);
        }
    }

    /*
    @Usage               : To delete queue's on status inactive
    @Param queryParam    : request params
    @return Array        :
    */

    async deleteQueues(resetLeadDto: ResetLeadDto) {
        const { lead_group_uuid, campaign_uuid, tenant_uuid } = resetLeadDto;
        try {
            let result: any = await this.leads_in_queue.deleteMany({ $and: [{ lead_group_uuid }, { campaign_uuid }, { tenant_uuid }] }).exec();
            if (result.deletedCount == 0 && result.deletedCount == 0) {
                Logger.error(`Unable to add leads from queue ==> lead_group_uuid : ${lead_group_uuid} , campaign_uuid : ${lead_group_uuid} , tenant_uuid :${tenant_uuid}  \n`);
            } else {
                await this.commonDbFn.leads_in_queue_count_update(this.leads_in_queue, this.outbound_campaign, campaign_uuid)
                Logger.debug("Leads deleted successfully from queue , on action of reset lead \n");
            }
        } catch (error) {
            Logger.error(`Error in catch block ==> deleteQueues()`, error.message);
        }
        return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, `Lead deleted successfully`);
    }

    async campaign_dial_level(uuid: string, body: any) {
        try {
            const updatedCampaign = await this.outbound_campaign.updateOne(
                { uuid: uuid },
                { concurrent_call: body.dial_level }
            );
            if (!updatedCampaign) {
                // Handle the case where the campaign with the provided UUID is not found
                return { message: `Campaign with UUID ${uuid} not found.` };
            }
            Logger.debug(`Campaign dial level updated successfully for UUID ${uuid}`);
            Logger.debug("Campaign dial level updated successfully. \n");
            // return { message: 'Campaign dial level updated successfully.' };
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, `Campaign dial level updated successfully.`);

        } catch (error) {
            // Handle errors and return error response
            // console.error( error );
            // return { error: 'Failed to update campaign dial level.' };
            Logger.error(`Failed to update campaign dial level.`, error.message);
        }
    }
}
