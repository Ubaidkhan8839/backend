import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import { CampaignReportDocument, CampaignReportSchema } from "../schema/campaign-report.schema";
import { CdrsDocument, CdrsSchema } from "src/modules/cdrs/schema/cdrs.schema";
import { DispositionDocument, DispositionSchema } from "src/modules/disposition/schema/disposition.schema";
import * as moment from 'moment-timezone';
import { AgentCampaignReportDocument, AgentCampaignReportSchema } from "src/modules/call-center/schema/agent-campaign-report.schema";
@Injectable()

export class CampaignReportService {

  public dropDispositionUUID;
  public saleDispositionUUID;

  /*
  @Usage : To load voicemail schema and other libraries
  @Param @InjectModel: It will load voicemail schema
  @Param commonDbFn: To use commonly created mongoDB functions
  @return : Object[voicemail,commonFn,commonDbFn]
  */


  constructor(
    @InjectModel(CampaignReportSchema.name) private readonly campaign_report: Model<CampaignReportDocument>,
    @InjectModel(CdrsSchema.name) private readonly cdrs: Model<CdrsDocument>,
    @InjectModel(DispositionSchema.name) private readonly disposition: Model<DispositionDocument>,
    @InjectModel(AgentCampaignReportSchema.name) private readonly agent_campaign_report: Model<AgentCampaignReportDocument>,
    private readonly commonDbFn: CommonDBFunctions
  ) { }


  /*
  @Usage             : To get records based on limit,page,search
  @Param queryParams : It will contain page(default=1),limit(default=10),search
  @return Object     : Array of an object with total count of campaign report with data
  */

  async findAll(queryParams) {
    //let searchFields: any = ["campaign_name", "logged_in_agent", "lead_dialed", "answered_call", "drop_calls", "sale_count", "incoming_calls", "acd"];
    let searchFields = ["campaign_name"];
    let { callstart, callend, campaign_uuid, timezone, tenant_uuid , doQuery , page, limit, search } = queryParams;
    if (callstart != '' && callstart != undefined && callend != '' && callend != undefined) {

      /*let matchFileds = [],result,statusCode;
      
      callstart = moment.tz(callstart, timezone);
      callend = moment.tz(callend, timezone);

      matchFileds.push({ tenant_uuid }, { createdAt: { $gte: `${callstart.toDate()}`, $lte: `${callend.toDate()}` } });
      if(campaign_uuid != "" && campaign_uuid != undefined) matchFileds.push({campaign_uuid});
      result = await this.campaign_report.find({ $and: matchFileds }).exec();*/
      let matchFileds = [],result,statusCode,searchParams = [];
      if(doQuery != undefined ){
       result =  await this.searchCampaign(queryParams);
      }else{
	const perPage = Number(queryParams.limit) || 10;
        const currentPage = Number(queryParams.page) || 1;
        const skip = perPage * (currentPage - 1);

        callstart = moment.tz(callstart, timezone);
        callend = moment.tz(callend, timezone);
        
	matchFileds.push({ tenant_uuid }, { createdAt: { $gte: `${callstart.toDate()}`, $lte: `${callend.toDate()}` } });
	if(campaign_uuid != "" && campaign_uuid != undefined) matchFileds.push({campaign_uuid});
        
	//Add search parameters
        if (search != "" && search != undefined) {
          if (queryParams.search != "" && queryParams.search != undefined) {
            searchFields.map((data) => {
              searchParams.push({ [data]: { '$regex': queryParams.search, '$options': 'i' } })
            });
            matchFileds.push({ '$or': searchParams });
            // query = { '$or': searchParams };
          }
        }
	result = await this.campaign_report.find({ $and: matchFileds }).limit(perPage).skip(skip).exec();
      }
      statusCode = result.length > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND;
      return this.commonDbFn.sendResponseWithMessage(statusCode,result);
    } else {
      return this.commonDbFn.findAllWithPagination(this.campaign_report, queryParams, searchFields);
    }
  }

  /*
  @Usage              : To get records based on searched data
  @Param searchParams : Search parameters
  @return Object      : Array of an object with total count of campaign report with data
  */

  async searchCampaign(searchParams) {
    const { campaign_uuid, tenant_uuid } = searchParams;
    let allCampaigns = campaign_uuid.split(",");
    await this.campaign_report.deleteMany({ tenant_uuid });
    let finalResult =  await this.searchCampaignreport(searchParams, allCampaigns);
    await this.campaign_report.insertMany(finalResult, { ordered: false });
    
    //Pagination
    const perPage = Number(searchParams.limit) || 10;
    const currentPage = Number(searchParams.page) || 1;
    const skip = perPage * (currentPage - 1);
    return this.campaign_report.find({ tenant_uuid }).limit(perPage).skip(skip).exec();
  }

  /*
  @Usage              : To filter records based on searched data
  @Param searchParams : Search parameters
  @Param insertedData : Data which inserted into campaign report
  @Param allCampaigns : Contains all campaign of tenant
  @return Object      : Array of an object with total count of campaign report with data
  */

  async searchCampaignreport(searchParams, allCampaigns) {

    let { tenant_uuid, timezone, callstart, callend } = searchParams;
    callstart = moment.tz(callstart, timezone);
    callend = moment.tz(callend, timezone);

    //Fetch total logged in agent based on search parameter
    let getAggentLoggedIn = await this.getAggentLoggedIn(tenant_uuid, callstart, callend, allCampaigns);

    //Fetch cdrs required data based on search parameter
    let getCdrsDetails = await this.getLeadDialed(tenant_uuid, callstart, callend, allCampaigns);
    const mergedArray = [...getAggentLoggedIn, ...getCdrsDetails];
    let finalResult = await this.getFinalDataForCampaignReport(mergedArray, "campaign_uuid");
    return finalResult;
  }

  /*
  @Usage              : To get logged in agent based on searched data
  @Param tenant_uuid  : uuid of tenant
  @Param callstart    : Start date of search
  @Param callend      : End date of search
  @Param allCampaigns : Contains all campaign of tenant
  @return Object      : Array of an object with total count of logged in agent
  */

  async getAggentLoggedIn(tenant_uuid, callstart, callend, allCampaigns) {

    //Variable declaration
    let finalArr = [], campaign_name, outboundCampaign, inboundCampaign, blendedCampaign;
    try {
      let agentCampaignReportDetails = await this.agent_campaign_report.aggregate([
        { $match: { tenant_uuid, campaign_uuid: { $in: allCampaigns }, login_status: "0", createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() } } },
        {
          $lookup: { from: "outbound_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "outbound_campaign" }
        },
        {
          $lookup: { from: "inbound_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "inbound_campaign" }
        },
        {
          $lookup: { from: "blended_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "blended_campaign" }
        },
        { $sort: { _id: -1 } },
        {
          $group: {
            _id: {
              campaign_uuid: "$campaign_uuid",
              agent_uuid: "$agent_uuid"
            },
	    "outbound_campaign_details": { "$first": "$outbound_campaign.name" },
            "inbound_campaign_details": { "$first": "$inbound_campaign.name" },
            "blended_campaign_details": { "$first": "$blended_campaign.name" },
	     loginStatusSet: { $addToSet: '$login_status' },
          }
        },
	{
          $group: {
            _id: '$_id.campaign_uuid',
            loginStatusSet: { $addToSet: { agent_uuid: '$_id.agent_uuid', login_status: 0 } },
            "outbound_campaign_details": { "$first": "$outbound_campaign_details" },
            "inbound_campaign_details": { "$first": "$inbound_campaign_details" },
            "blended_campaign_details": { "$first": "$blended_campaign_details" },
          },
        }
      ]).exec();


      if (agentCampaignReportDetails.length > 0) {
        agentCampaignReportDetails.map((data) => {
          outboundCampaign = data?.outbound_campaign_details;
          inboundCampaign = data?.inbound_campaign_details;
          blendedCampaign = data?.blended_campaign_details;

          if (outboundCampaign?.length > 0 || inboundCampaign?.length > 0 || blendedCampaign?.length > 0) {
            campaign_name = outboundCampaign?.length > 0 ? outboundCampaign[0] : (inboundCampaign?.length > 0 ? inboundCampaign[0] : blendedCampaign[0]);
            finalArr.push({ campaign_name, logged_in_agent : data?.loginStatusSet?.length, campaign_uuid: data._id , tenant_uuid });
          }
        });

      }
    } catch (error) {
      Logger.error(`Error in catch block ==> searchCampaignreport()`, error.message);
    }
    return finalArr;
  }

  /*
  @Usage              : To get data from cdrs based on searched data
  @Param tenant_uuid  : uuid of tenant
  @Param callstart    : Start date of search
  @Param callend      : End date of search
  @Param allCampaigns : Contains all campaign of tenant
  @return Object      : Array of an object with details of cdrs
  */

  async getLeadDialed(tenant_uuid, callstart, callend, allCampaigns) {
    let finalArr = [];
    try {
      if (this.dropDispositionUUID == undefined && this.saleDispositionUUID == undefined) {

        let dispositionDetails = await this.disposition.find({ code: { $in: ["SALE", "DROP"] } });
        let dropDispositionUUID = dispositionDetails.filter(item => item.code == "DROP");
        this.dropDispositionUUID = dropDispositionUUID[0].disposition_uuid;
        let saleDispositionUUID = dispositionDetails.filter(item => item.code == "SALE");
        this.saleDispositionUUID = saleDispositionUUID[0].disposition_uuid;
      }

      let result = await this.cdrs.aggregate([
        { $match: { tenant_uuid, campaign_uuid: { $in: allCampaigns }, createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() } } },
	{
            $lookup: { from: "outbound_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "outbound_campaign" }
        },
        {
            $lookup: { from: "inbound_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "inbound_campaign" }
        },
        {
            $lookup: { from: "blended_campaign", localField: "campaign_uuid", foreignField: "uuid", as: "blended_campaign" }
        },
        {
          $group: {
            _id: "$campaign_uuid",
	    outbound_campaign: { "$first": "$outbound_campaign.name" },
	    inbound_campaign : {"$first": "$inbound_campaign.name"},
	    blended_campaign: { "$first": "$blended_campaign.name" },
            leadDialed: {
              $sum: {
                $cond: {
                  if: { $ne: ['$lead_uuid', ""] },
                  then: 1,
                  else: 0,
                },
              },
            },
            answeredCalls: {
              $sum: {
                $cond: {
                  if: { $gt: ['$billsecond', 0] },
                  then: 1,
                  else: 0,
                },
              },
            },
            dropCalls: {
              $sum: {
                $cond: {
                  if: { $eq: ['$hangup_cause', this.dropDispositionUUID] },
                  then: 1,
                  else: 0,
                },
              },
            },
            saleCount: {
              $sum: {
                $cond: {
                  if: { $eq: ['$hangup_cause', this.saleDispositionUUID] },
                  then: 1,
                  else: 0,
                },
              },
            },
            incomingCalls: {
              $sum: {
                $cond: {
                  if: { $eq: ['$direction', 'inbound'] },
                  then: 1,
                  else: 0,
                },
              },
            },
            totalBillsecond: {
              $sum: {
                $cond: {
                  if: { $gt: ['$billsecond', 0] },
                  then: "$billsecond",
                  else: 0,
                },
              },
            },
          }
        }
      ]).exec();

      if (result.length > 0) {
        result.map((data) => {
          finalArr.push({
            lead_dialed: data?.leadDialed,
            campaign_uuid: data?._id,
            answered_call: data?.answeredCalls,
            drop_calls: data?.dropCalls,
            sale_count: data?.saleCount,
            incoming_calls: data?.incomingCalls,
            acd: Math.round( (data?.totalBillsecond / data?.answeredCalls) ) || 0,
            tenant_uuid,
	    campaign_name : (data.outbound_campaign[0].length > 0 ? data.outbound_campaign[0] : (data.inbound_campaign[0].length > 0 ? data.inbound_campaign[0] : data.blended_campaign[0]) )
          });
        })
      }
    } catch (error) {
      Logger.error(`Error in catch block ==> getLeadDialed()`, error.message);
    }
    return finalArr;
  }

  /*
  @Usage              : To get data from cdrs based on searched data
  @Param mergedArray  : Arrays need to be merged
  @Param key          : Unique filter key
  @return Object      : Array of an object with details of cdrs
  */

  async getFinalDataForCampaignReport(mergedArray, key) {
    return Object.values(mergedArray.reduce((acc, obj) => {
      const keyValue = obj[key];

      if (!acc[keyValue]) {
        acc[keyValue] = { ...obj };
      } else {
        acc[keyValue] = { ...acc[keyValue], ...obj };
      }

      return acc;
    }, {}));
  }
}


