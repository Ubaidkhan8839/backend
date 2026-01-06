import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import * as moment from 'moment-timezone';
import { UserPerformanceReportDocument, UserPerformanceReportSchema } from "../schema/user-performance-report.schema";
import { CdrsSummaryDocument, CdrsSummarySchema } from "src/modules/cdrs/schema/cdrs-summary.schema";
import { AgentLoginLogoutDocument, AgentLoginLogoutSchema } from "src/modules/call-center/schema/agent-login-logout.schema";
import { CdrsDocument, CdrsSchema } from "src/modules/cdrs/schema/cdrs.schema";
import { IdleStateAgentDocument, IdleStateAgentSchema } from "src/modules/call-center/schema/idle-state-agent.schema";
import { BreakcodeDocument, BreakcodeSchema } from "src/modules/breakcode/schema/breakcode.schema";
//import { AcwAgentDocument, AcwAgentSchema } from "src/modules/call-center/schema/acw-agent.schema";


@Injectable()
export class UserPerformanceReportService {

  /*
  @Usage              : To load user performance report schema and other libraries
  @Param @InjectModel : It will load user performance report schema
  @Param commonDbFn   : To use commonly created mongoDB functions
  @return Object      : [user performance report,commonDbFn]
  */

  constructor(
    private readonly commonDbFn: CommonDBFunctions,
    @InjectModel(UserPerformanceReportSchema.name) private readonly user_performance_report: Model<UserPerformanceReportDocument>,
    @InjectModel(CdrsSummarySchema.name) private readonly cdrs_summary: Model<CdrsSummaryDocument>,
    @InjectModel(CdrsSchema.name) private readonly cdrs: Model<CdrsDocument>,
    @InjectModel(AgentLoginLogoutSchema.name) private readonly agent_login_logout_report: Model<AgentLoginLogoutDocument>,
    @InjectModel(IdleStateAgentSchema.name) private readonly idle_state_agent: Model<IdleStateAgentDocument>,
    @InjectModel(BreakcodeSchema.name) private readonly breakcode: Model<BreakcodeDocument>,
    //@InjectModel(AcwAgentSchema.name) private readonly acw_agent: Model<AcwAgentDocument>,
  ) { }

/**
 * Calculate total session time (from first login to last logout)
 * This calculates the SPAN of time from login to logout (includes break time)
 */
async get_total_session_time(alldata) {
    if (alldata.length === 0) return 0;
    
    let sessions = [];
    let sessionStart = null;
    let inSession = false;
    
    for (let i = 0; i < alldata.length; i++) {
        let entry = alldata[i];
        
        // Login (status=0) - start of session or return from break
        if (entry.login_status == 0) {
            // Only set sessionStart if we're not already in a session
            if (!inSession) {
                sessionStart = entry.date;
                inSession = true;
            }
            // If we're already in session, this is just returning from break
            // Don't reset sessionStart - the session continues
        }
        // Break (status=1) - agent goes on break but session continues
        else if (entry.login_status == 1) {
            // Session continues, don't do anything
        }
        // Logout (status=2) - end of session
        else if (entry.login_status == 2) {
            if (inSession && sessionStart) {
                let duration = this.calculateHours(sessionStart, entry.date);
                if (duration > 0) {
                    sessions.push(duration);
                }
                sessionStart = null;
                inSession = false;
            }
        }
    }
    
    // Handle case where agent is still logged in (no logout entry)
    // This shouldn't happen in your data, but good to handle
    if (inSession && sessionStart) {
        Logger.warn('Agent session has no logout entry');
    }
    
    return sessions.reduce((acc, val) => acc + val, 0);
}

/**
 * Calculate ALL break hours (both billable and non-billable)
 */
async get_all_breakhours(alldata) {
    let effectiveHours = [];
    
    for (let i = 0; i < alldata.length - 1; i++) {
        let currentEntry = alldata[i];
        let nextEntry = alldata[i + 1];
        
        // Break start (status=1 with breakcode) to break end (status=0 or 2)
        if (currentEntry.login_status == 1 && 
            currentEntry.breakcode_uuid &&
            (nextEntry.login_status == 0 || nextEntry.login_status == 2)) {
            
            let calculateHours = this.calculateHours(currentEntry.date, nextEntry.date);
            if (calculateHours > 0) {
                effectiveHours.push(calculateHours);
            }
        }
    }
    
    return effectiveHours.reduce((acc, val) => acc + val, 0);
}

/**
 * Calculate ONLY non-billable break hours (where billable = "1")
 */
async get_non_billable_breakhours(alldata) {
    let effectiveHours = [];
    let breakentries = [];
    
    // Filter entries that have breakcode_uuid
    for (let i = 0; i < alldata.length; i++) {
        if (alldata[i].breakcode_uuid) {
            breakentries.push(alldata[i]);
        }
    }

    if (breakentries.length === 0) return 0;

    // Fetch break codes to check billable status
    let breakCodeUuids = breakentries.map(entry => entry.breakcode_uuid).filter(Boolean);
    let uniqueBreakCodeUuids = [...new Set(breakCodeUuids)];

    let breakCodes = await this.breakcode.find({
        uuid: { $in: uniqueBreakCodeUuids }
    }).lean();

    // Create a map for quick lookup
    let breakCodeMap = {};
    breakCodes.forEach((bc: any) => {
        breakCodeMap[bc.uuid] = bc.billable;
    });

    // Calculate hours for non-billable breaks
    for (let j = 0; j < breakentries.length - 1; j++) {
        let currentEntry = breakentries[j];
        let nextEntry = breakentries[j + 1];
        
        // Break start to break end
        if (currentEntry.login_status == 1 && 
            (nextEntry.login_status == 0 || nextEntry.login_status == 2)) {
            
            let breakCodeUuid = currentEntry.breakcode_uuid;
            
            // Only count if non-billable (billable = "1")
            if (breakCodeMap[breakCodeUuid] === "1") {
                let calculateHours = this.calculateHours(currentEntry.date, nextEntry.date);
                if (calculateHours > 0) {
                    effectiveHours.push(calculateHours);
                }
            }
        }
    }

    return effectiveHours.reduce((acc, val) => acc + val, 0);
}

  /*
  @Usage             : To get records based on limit,page,search
  @Param queryParams : It will contain page(default=1),limit(default=10),search
  @return Object     : Array of an object with total count of campaign report with data
  */

  async findAll(queryParams) {
    let searchFields = ["username"];
    return this.commonDbFn.findAllWithPagination(this.user_performance_report, queryParams, searchFields);
  }

  /*
  @Usage              : To get report of user's
  @return Object      : [user performance report,commonDbFn]
  */

  async getUserPerfomanceWiseReport(searchedData) {
    const { tenant_uuid, user_uuid, page, limit } = searchedData;
    let allUsers = user_uuid?.split(",");
    await this.user_performance_report.deleteMany({ tenant_uuid });
    let result = await this.getReportData(searchedData, allUsers);

    //Insert data into DB
    await this.user_performance_report.insertMany(result, { ordered: false });

    //Fetch data with pagination
    const perPage = Number(limit) || 10;
    const currentPage = Number(page) || 1;
    const skip = perPage * (currentPage - 1);
    result = await this.user_performance_report.find({ tenant_uuid }).limit(perPage).skip(skip).exec();
    let totalCount = result.length ? await this.user_performance_report.find({ tenant_uuid }).count().exec() : 0;
    let statusCode = result.length ? HttpStatus.OK : HttpStatus.NOT_FOUND;
    return this.commonDbFn.sendResponseWithCount(statusCode, result, totalCount);
  }

  /*
  @Usage              : To get report of user's
  @Param searchedData : It will contain page(default=1),limit(default=10),search
  @Param allUsers     : all searched user list
  @return             : Array of an object with user perfomance report details
  */

  /*async getReportData(searchedData, allUsers) {
    let { tenant_uuid, timezone, callstart, callend } = searchedData;
    callstart = moment.tz(callstart, timezone);
    callend = moment.tz(callend, timezone);

    //Fetch call's data by user
    let getUsersCallData = await this.fetchDataFromCdrsSummary(tenant_uuid, callstart, callend, allUsers);

    //Get agent's login/break entires
    let getAgentHistory = await this.getAgentHistory(tenant_uuid, callstart, callend, allUsers, timezone);

    //Calculate Idle & ACW
    let getAgentIdleACWHistory = await this.getIdleAndACWTime(tenant_uuid, callstart, callend, allUsers, timezone);

    //Merge calls and agent data
    let result = await this.mergeCallsAndAgentData(getUsersCallData, getAgentHistory);

    //Merge Idle history with ==> call and agent data
    result = await this.mergeCallsAgentAndIdleData(result, getAgentIdleACWHistory);

    return result;
  }*/

  async getReportData(searchedData, allUsers) {
    // let { tenant_uuid, timezone, callstart, callend } = searchedData;
    let { tenant_uuid, timezone, startdate, enddate } = searchedData;
    startdate = moment.tz(startdate, timezone);
    enddate = moment.tz(enddate, timezone);

    //Fetch call's data by user
    let getUsersCallData = await this.fetchDataFromCdrsSummary(tenant_uuid, startdate, enddate, allUsers);

    //Get agent's login/break entires
    let getAgentHistory = await this.getAgentHistory(tenant_uuid, startdate, enddate, allUsers, timezone);

    //Calculate Idle & ACW
    let getAgentIdleACWHistory = await this.getIdleAndACWTime(tenant_uuid, startdate, enddate, allUsers, timezone);

    //Merge calls and agent data
    let result = await this.mergeCallsAndAgentData(getUsersCallData, getAgentHistory);

    //Merge Idle history with ==> call and agent data
    result = await this.mergeCallsAgentAndIdleData(result, getAgentIdleACWHistory);

    return result;
  }

  /*
  @Usage              : To get calls data of user's
  @Param tenant_uuid  : uuid of tenant
  @Param callstart    : start date of search
  @Param callend      : end date of search
  @Param allUsers     : all searched user list
  @return             : Array of an object with call details of user's
  */

  async fetchDataFromCdrsSummary(tenant_uuid, callstart, callend, allUsers) {
    //Variable declaration
    let finalArr = [];
    try {
     //createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() }
      let cdrsSummaryDetails = await this.cdrs_summary.aggregate([
        { $match: { tenant_uuid, user_uuid: { $in: allUsers }  , createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() } } },
        {
          $lookup: { from: "user", localField: "user_uuid", foreignField: "uuid", as: "user" }
        },
        { $sort: { _id: -1 } },
        {
          $group: {
            _id: "$user_uuid",
            success: { $sum: "$success" },
            acd: { $sum: "$billsecond" },
            username: { "$first": "$user.username" },
            totalInboundCalls: {
              $sum: {
                $cond: {
                  if: { $eq: ['$direction', "inbound"] },
                  then: 1,
                  else: 0,
                },
              },
            },
            totalOutboundCalls: {
              $sum: {
                $cond: {
                  if: { $eq: ['$direction', "outbound"] },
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
            totalBillseconds: {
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

      if (cdrsSummaryDetails.length) {
        cdrsSummaryDetails.map((data) => {
          finalArr.push({
            user_uuid: data._id,
            username: data.username[0],
            inbound_call_count: data.totalInboundCalls,
            outbound_call_count: data.totalOutboundCalls,
            acd: this.calculateAcd(data.acd, data.success),
            talk_time: this.calculateAcd("", "", data.totalBillseconds,true),
            tenant_uuid
          })
        });
        return finalArr;
      }
    } catch (error) {
      Logger.error(`Error in catch block ==> fetchDataFromCdrsSummary()`, error.message);
    }
  }

  /*
  @Usage            : To get calculated ACD
  @Param acd        : Count of acd
  @Param success    : Count of success
  @Param billsecond : Total billsecond agent wise
  @return           : acd / talk time value in format [minutes:seconds]
  */

  calculateAcd(acd, success, billsecond = "",formatToHHMMSS=false) {
    let val : any = (billsecond != "") ? billsecond : (acd / success);
    const duration = moment.duration(val, 'seconds');
    if(isNaN(val)) return "00:00:00";
    if(formatToHHMMSS){
	return `${duration.hours().toString().padStart(2, '0')}:${duration.minutes().toString().padStart(2, '0')}:${duration.seconds().toString().padStart(2, '0')}`;	
    }else{
  	return `${duration.minutes().toString().padStart(2, '0')}:${duration.seconds().toString().padStart(2, '0')}`;  
    }
  }

  /*
  @Usage             : To get agent data logged in, break time , idle time
  @Param tenant_uuid : uuid of tenant
  @Param callstart   : callstart date 
  @Param callend     : callend date
  @Param allUsers    : Users that searched for 
  @return            : Agent's data with required details
  */

async getAgentHistory(tenant_uuid, callstart, callend, allUsers, timezone) {
    try {
      callstart = moment.tz(callstart, timezone);
      callend = moment.tz(callend, timezone);
      
      let result = await this.agent_login_logout_report
        .aggregate([
          {
            $match: {
              tenant_uuid,
              agent_uuid: { $in: allUsers },
              createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() },
            },
          },
          {
            $lookup: {
              from: "breakcodes",
              localField: "breakcode_uuid",
              foreignField: "uuid",
              as: "breakcode",
            },
          },
          {
            $addFields: {
              breakcode: {
                $cond: [
                  {
                    $and: [
                      { $ne: ["$breakcode_uuid", null] },
                      { $ne: ["$breakcode_uuid", ""] },
                    ],
                  },
                  { $arrayElemAt: ["$breakcode", 0] },
                  null,
                ],
              },
            },
          },
          {
            $sort: { createdAt: 1 }
          },
          {
            $group: {
              _id: {
                agent_uuid: "$agent_uuid",
              },
              data: {
                $push: {
                  login_status: "$login_status",
                  date: "$createdAt",
                  breakcode_uuid: "$breakcode_uuid",
                  breakcode: "$breakcode",
                },
              },
            },
          },
        ])
        .exec();

      if (!result.length) return [];

      let hoursArr = [];

      for (let i = 0; i < result.length; i++) {
        let allEntries = result[i].data;

        // Calculate total session time (first login to last logout)
        let totalSessionTime = await this.get_total_session_time(allEntries);
        
        // Calculate ALL break hours (billable + non-billable)
        let allBreakHoursMs = await this.get_all_breakhours(allEntries);
        
        // Calculate only non-billable break hours
        let nonBillableBreakHoursMs = await this.get_non_billable_breakhours(allEntries);
        
        // Billable break hours
        let billableBreakHoursMs = allBreakHoursMs - nonBillableBreakHoursMs;

        // Gross login hours = total session - all breaks + billable breaks
        // OR simply: total session - non-billable breaks
        let grossLoginHours = totalSessionTime - nonBillableBreakHoursMs;
        
        // Net login hours = total session - all breaks
        let netLoginHours = totalSessionTime - allBreakHoursMs;

        // Validate: should never be negative
        if (grossLoginHours < 0) {
          Logger.warn(`Negative gross login hours for agent ${result[i]._id.agent_uuid}`);
          grossLoginHours = 0;
        }
        
        if (netLoginHours < 0) {
          Logger.warn(`Negative net login hours for agent ${result[i]._id.agent_uuid}`);
          netLoginHours = 0;
        }

        hoursArr.push({
          user_uuid: result[i]._id.agent_uuid,
          loggedInHours: this.getTimeInHoursAndMinutes(grossLoginHours),
          breakHours: this.getTimeInHoursAndMinutes(allBreakHoursMs),
          net_login_hours: this.getTimeInHoursAndMinutes(netLoginHours),
        });
      }

      return hoursArr;
    } catch (error) {
      Logger.error(`Error in catch block ==> getAgentHistory()`, error.message);
    }
  }
  /*
    @Usage             : To get effective hours of logged in user by each date
    @Param allEntries  : Array of each date
    @return String     : gross hours
    */

  async getEffectiveHours(allEntries) {
    let effectiveHours = this.calculateEffectiveHours(allEntries);
    return effectiveHours
  }

  /*
  @Usage             : Calculate effective hours of logged in user by each date
  @Param allEntries  : Array of each date
  @return String     : difference between dates
  */

  async calculateEffectiveHours(allDates) {
    let i, calculateHours, effectiveHours = [];
    let len = allDates.length;
    len = len / 2;

    for (i = 0; i < len; i++) {
      try {
        calculateHours = this.calculateHours(allDates[i].date, allDates[i + 1].date, "EH");
        effectiveHours.push(calculateHours);
      } catch (error) {
        Logger.error("Error in calculating effective hours", error.message);
      }
    }

    // Do sum of all difference between dates
    var diff = effectiveHours.reduce((accumulator, currentValue) => {
      return accumulator + currentValue
    }, 0);
    return diff;
  }

  /*
  @Usage             : To calculate hours of logged in user by each date
  @Param startDate   : Start datetime of a day of logged in agent
  @Param endDate     : End datetime of a day of logged in agent
  @return Object     : Array of an object with total count of login logout report with data
  */

  calculateHours(startDate, endDate, type = "") {
    const date1: any = new Date(startDate);
    const date2: any = new Date(endDate);
    var diff = date2 - date1;
    return diff;
  }

  /*
  @Usage             : Convert difference in hour and minute
  @Param diff        : Time difference
  @return String     : Format [Ex : 1h 2m]
  */

  getTimeInHoursAndMinutes(diff) {
    const duration = moment.duration(diff, "milliseconds");
    return `${duration.hours().toString().padStart(2, '0')}:${duration.minutes().toString().padStart(2, '0')}:${duration.seconds().toString().padStart(2, '0')}`;
  }

  /*
  @Usage             : To get single data for each user
  @Param hoursArr    : Combined data of all dates with user's
  @return Object 
  */

  getSingleDataForEachUser(hoursArr) {
    interface RowType {
      user_uuid: string;
      _logged_ms: number;
      _break_ms: number;
      _net_ms: number;
      loggedInHours?: string;
      breakHours?: string;
      net_login_hours?: string;
    }

    const arr = hoursArr as RowType[];

    const combined: Record<string, RowType> = {};

    for (const row of arr) {
      if (!combined[row.user_uuid]) {
        combined[row.user_uuid] = {
          user_uuid: row.user_uuid,
          _logged_ms: 0,
          _break_ms: 0,
          _net_ms: 0,
        };
      }

      combined[row.user_uuid]._logged_ms += row._logged_ms ?? 0;
      combined[row.user_uuid]._break_ms += row._break_ms ?? 0;
      combined[row.user_uuid]._net_ms += row._net_ms ?? 0;
    }

    return Object.values(combined).map((u) => ({
      user_uuid: u.user_uuid,
      loggedInHours: this.getTimeInHoursAndMinutes(u._logged_ms),
      breakHours: this.getTimeInHoursAndMinutes(u._break_ms),
      net_login_hours: this.getTimeInHoursAndMinutes(u._net_ms),
    }));
  }

  /*
  @Usage                  : Combine calls data and agent data
  @Param callsData        : Calls data
  @Param getAgentHistory  : Agent's data
  @return Array 
  */

  mergeCallsAndAgentData(callsData, getAgentHistory) {
    let filterData, finalData = [];

    callsData?.map((data) => {
      filterData = getAgentHistory?.filter(item => item.user_uuid == data.user_uuid); //Compare user uuid
      if (filterData?.length) {
        finalData.push({ ...data, login_hours: filterData[0].loggedInHours, break_time: filterData[0].breakHours,net_login_hours: filterData[0].net_login_hours });
      } else {
        finalData.push({ ...data, login_hours: '0h 0m', break_time: '0h 0m', net_login_hours: "00:00:00" });
      }
    });


    if (callsData == undefined) {
      getAgentHistory?.map((data) => {
        finalData.push({ ...data, login_hours: data.loggedInHours, break_time: data.breakHours, user_uuid: data.user_uuid, });
      });
    }
    return finalData;
  }

  /*
  @Usage           : To get disposition details with count
  @Param data      : Calls data
  @return Object   : Array of an object with disposition details
  */

  async fetchDispositionsDetails(data) {
    let { id, tenant_uuid, callstart, callend, timezone } = data;
    callstart = moment.tz(callstart, timezone);
    callend = moment.tz(callend, timezone);
    //createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() }
    let result = await this.cdrs.aggregate([
      {
        $match: { tenant_uuid, user_uuid: id  , createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() } }
      },
      {
        $lookup: { from: "disposition", localField: "hangup_cause", foreignField: "disposition_uuid", as: "disposition" }
      },
      {
        $group: {
          _id: {
            user_uuid: "$user_uuid",
            disposition: "$hangup_cause",
          },
          count: { $sum: 1 },
          disposition_name: { "$first": "$disposition.name" },
        }
      }
    ]).exec();
    let statusCode = HttpStatus.NOT_FOUND;
    let finalArray = [];
    if (result.length) {
      statusCode = HttpStatus.OK;
      result.map((data) => {
        finalArray.push({
          user_uuid: data._id.user_uuid,
          disposition_name: data.disposition_name[0],
          count: data.count
        });
      });
    }
    return this.commonDbFn.sendResponseWithMessage(statusCode, finalArray);
  }

  /*
  @Usage             : To get agent data logged in, break time , idle time
  @Param tenant_uuid : uuid of tenant
  @Param callstart   : callstart date 
  @Param callend     : callend date
  @Param allUsers    : Users that searched for 
  @return            : Agent's data with required details
  */

async getIdleAndACWTime(tenant_uuid, callstart, callend, allUsers, timezone) {
    try {
      callstart = moment.tz(callstart, timezone);
      callend = moment.tz(callend, timezone);
      let result = await this.idle_state_agent.aggregate([
        {
          $match: { tenant_uuid, agent_uuid: { $in: allUsers }, createdAt: { $gte: callstart.toDate(), $lte: callend.toDate() } }
        },
        {
          $sort: { createdAt: 1 } // Add sort here too
        },
        {
          $group: {
            _id: {
              agent_uuid: "$agent_uuid",
              // Remove date grouping here as well
            },
            data: {
              $push: { status: "$status", date: "$createdAt" }
            }
          },
        }
      ]).exec();
      let i, j, len = result.length, diff, allDatesLen, allDates, duration, agent_uuid, filterData, finalArray = [], totalIdleTime, matchedIndex;

      for (i = 0; i < len; i++) {
        agent_uuid = result[i]._id.agent_uuid;
        allDates = result[i].data;
        allDatesLen = allDates.length;
        for (j = 0; j < allDatesLen; j++) {
          switch (allDates[j].status) {
            case "0":
              diff = this.calculateHours(allDates[j]?.date, allDates[j + 1]?.date);
              duration = this.getTimeInHoursAndMinutes(diff);
              filterData = finalArray.filter(item => (item.agent_uuid === agent_uuid && item.status === 0));

              if (filterData?.length) {
                totalIdleTime = this.addTimeDurations(filterData[0]?.duration, duration);
                matchedIndex = finalArray.findIndex(obj => (obj.agent_uuid === agent_uuid && obj.status === 0));
                finalArray[matchedIndex]["duration"] = totalIdleTime;
              } else {
                finalArray.push({ agent_uuid, duration, status: 0 });
              }
              break;
            case "5":
              diff = this.calculateHours(allDates[j]?.date, allDates[j + 1]?.date);
              duration = this.getTimeInHoursAndMinutes(diff);
              filterData = finalArray.filter(item => (item.agent_uuid === agent_uuid && item.status === 5));

              if (filterData?.length) {
                totalIdleTime = this.addTimeDurations(filterData[0]?.duration, duration);
                matchedIndex = finalArray.findIndex(obj => (obj.agent_uuid === agent_uuid && obj.status === 5));
                if (matchedIndex !== -1) finalArray[matchedIndex]["duration"] = totalIdleTime;
              } else {
                finalArray.push({ agent_uuid, duration, status: 5 });
              }
              break;
            case "4":
              diff = this.calculateHours(allDates[j]?.date, allDates[j + 1]?.date);
              duration = this.getTimeInHoursAndMinutes(diff);
              filterData = finalArray.filter(item => (item.agent_uuid === agent_uuid && item.status === 4));

              if (filterData?.length) {
                totalIdleTime = this.addTimeDurations(filterData[0]?.duration, duration);
                matchedIndex = finalArray.findIndex(obj => (obj.agent_uuid === agent_uuid && obj.status === 4));
                if (matchedIndex !== -1) finalArray[matchedIndex]["duration"] = totalIdleTime;
              } else {
                finalArray.push({ agent_uuid, duration, status: 4 });
              }
              break;
          }
        }
      }
      return finalArray;
    } catch (error) {
      Logger.error(`Error in catch block ==> getIdleTime()`, error.message);
    }
  }

  /*
  @Usage         : To add total time
  @Param time1   : first time to add
  @Param time2   : second time to add 
  @return String : (hh:mm) format
  */

  addTimeDurations(time1, time2) {
    const momentTime1 = moment.duration(time1);
    const momentTime2 = moment.duration(time2);
    const result = momentTime1.add(momentTime2);

    return `${result.hours().toString().padStart(2, '0')}:${result.minutes().toString().padStart(2, '0')}:${result.seconds().toString().padStart(2, '0')}`;
  }

  /*
  @Usage                    : To add total time
  @Param callsAndAgentData  : Contains user's call and agent history data
  @Param agentIdleData      : Contains agent idle & acw data 
  @return                   : Array of an object with combined values
  */

  mergeCallsAgentAndIdleData(callsAndAgentData, agentIdleData) {
    let filterDataIdle, filterDataACW, filterDataPause , finalData = [];

    callsAndAgentData?.map((data) => {
      filterDataIdle = agentIdleData?.filter(item => (item.agent_uuid == data.user_uuid && item.status == 0)); //Compare user uuid & status
      filterDataACW = agentIdleData?.filter(item => (item.agent_uuid == data.user_uuid && item.status === 5)); //Compare user uuid & status
      filterDataPause = agentIdleData?.filter( item => ( item.agent_uuid == data.user_uuid && item.status === 4 ) ); //Compare user uuid & status

      if (filterDataIdle?.length || filterDataACW?.length || filterDataPause?.length) {
        finalData.push({ ...data, total_idle_time: filterDataIdle[0]?.duration != undefined ? filterDataIdle[0]?.duration : "00:00", total_acw_time: filterDataACW[0]?.duration != undefined ? filterDataACW[0].duration : "00:00" , total_pause_time: filterDataPause[ 0 ]?.duration != undefined ? filterDataPause[ 0 ].duration : "00:00" });
      }
    });
    return finalData;
  }

  /*
  @Usage            : To calculate Idle and ACW common code
  @Param startDate  : start date for calculation
  @Param endDate    : end date for calculation 
  @Param agent_uuid : uuid of agent 
  @Param status     : contains status value (0 = Idle , 5 = ACW) 
  @return           : Filtered array
  */

  calculateIdleAndACW(startDate, endDate, agent_uuid, status) {
    let diff, duration, filterData, finalArray = [], totalIdleTime, matchedIndex;
    diff = this.calculateHours(startDate, endDate);
    duration = this.getTimeInHoursAndMinutes(diff);
    filterData = finalArray.filter(item => (item.agent_uuid === agent_uuid && item.status === status));
    return filterData;
  }

  async get_loginhours ( alldata ) {
    let i, j, calculateHours, effectiveHours = [], loginentries = [];
    let len = alldata.length;
    for ( i = 0; i < len; i++ ) {
      if ( alldata[ i ].breakcode_uuid == undefined ) {
        loginentries.push( alldata[ i ] )
      }
    }
    // console.log( loginentries );
    let login_len = loginentries.length;
    // login_len = login_len / 2;

    for ( j = 0; j < login_len; j += 2 ) {
      try {
        // console.log( 'first entry', loginentries[ j ].date );
        // console.log( 'first entry status', loginentries[ j ].login_status );
        // console.log( 'first increment enrty', loginentries[ j + 1 ].date );
        // console.log( 'first increment status', loginentries[ j + 1 ].login_status );
        if ( loginentries[ j ].login_status == 0 && loginentries[ j + 1 ].login_status == 2 ) {
          calculateHours = this.calculateHours( loginentries[ j ].date, loginentries[ j + 1 ].date, "EH" );
          // console.log( 'calculate_hours', calculateHours );
          effectiveHours.push( calculateHours );
        }

      } catch ( error ) {
        Logger.error( "Error in calculating effective hours", error.message );
      }
    }

    var diff = effectiveHours.reduce( ( accumulator, currentValue ) => {
      return accumulator + currentValue
    }, 0 );
    return diff;

  }

  async get_breakhours ( alldata ) {
    let i, j, calculateHours, effectiveHours = [], breakentries = [];
    let len = alldata.length;
    for ( i = 0; i < len; i++ ) {
      if ( alldata[ i ].breakcode_uuid != undefined && alldata[ i ].breakcode_uuid != '' ) {
        breakentries.push( alldata[ i ] );
      }
    }

    let break_len = breakentries.length;
    // break_len = break_len / 2;

    for ( j = 0; j < break_len; j += 2 ) {
      try {
        if ( breakentries[ j ].login_status == 1 && breakentries[ j + 1 ].login_status == 0 && breakentries[ j + 1 ].breakcode_uuid != '' ) {
          calculateHours = this.calculateHours( breakentries[ j ].date, breakentries[ j + 1 ].date, "EH" );
          effectiveHours.push( calculateHours );
        }

      } catch ( error ) {
        Logger.error( "Error in calculating effective hours", error.message );
      }
    }
    // console.log( effectiveHours );

    var diff = effectiveHours.reduce( ( accumulator, currentValue ) => {
      return accumulator + currentValue
    }, 0 );
    return diff;

  }



}
