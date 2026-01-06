import { HttpStatus, Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import { CommonFunctions } from "src/modules/common/common_functions";
import { CdrsDocument, CdrsSchema } from "../schema/cdrs.schema";
import { IvrDocument, IvrSchema } from "src/modules/ivr/schema/ivr.schema";
import { RinggroupDocument, RinggroupSchema } from "src/modules/ringgroup/schema/ringgroup.schema";
import { CallQueueDocument, CallQueueSchema } from "src/modules/call-queue/schema/call-queue.schema";
import { TenantDocument, TenantSchema } from "src/modules/tenant/schema/tenant.schema";
import * as moment from 'moment-timezone';
import { query } from "express";
import { CDRSArchieveSearchService } from "../services/cdrs-archive-search.service";
import { DispositionDocument, DispositionSchema } from "src/modules/disposition/schema/disposition.schema";

@Injectable()
export class CdrsService {

    /*
    @Usage              : To load cdrs schema and other libraries
    @Param @InjectModel : It will load cdrs schema
    @Param commonDbFn   : To use commonly created mongoDB functions
    @return Object      : [cdrs,commonDbFn]
    */

    constructor(
        @InjectModel(CdrsSchema.name) private readonly cdrs: Model<CdrsDocument>,
        @InjectModel(IvrSchema.name) private readonly ivr: Model<IvrDocument>,
        @InjectModel(RinggroupSchema.name) private readonly ring_group: Model<RinggroupDocument>,
        @InjectModel(CallQueueSchema.name) private readonly call_queue: Model<CallQueueDocument>,
        @InjectModel(DispositionSchema.name) private readonly disposition: Model<DispositionDocument>,
        @InjectModel(TenantSchema.name) private readonly tenant: Model<TenantDocument>,
        private readonly cDRSArchieveSearchService: CDRSArchieveSearchService,
        private readonly commonDbFn: CommonDBFunctions,
        private readonly commonFn: CommonFunctions,

    ) { }

    /*
    @Usage              : To search cdrs using advanced search
    @Param searchParams : Contains search paramaters
    @return Object      : Array of an object with total count of cdrs with data
    */

    async advancedSearch(searchParams) {
        let i, objectKeys, objectValues, len, filedName, filedValue, searchFlag, where: any = [], key, obj, result, count = 0;
        let objWC, whereClause: any = [];

        //Check Role type
        let { role, tenant_uuid, uuid } = searchParams;
        if (role == "tenant") {
            where.push({ tenant_uuid: tenant_uuid });
            whereClause.push({ tenant_uuid: tenant_uuid });
        } else if (role == "agent") {
            where.push({ user_uuid: uuid });
            whereClause.push({ user_uuid: uuid });
        }
        //Delete unnecessary details from request
        // if (searchParams.role == "master_admin" || searchParams.role == "tenant" || searchParams.role == "agent") {
        delete searchParams.tenant_uuid;
        delete searchParams.role;
        delete searchParams.domain;
        delete searchParams.uuid;
        // }


        let startDate: any = "";
        let endDate: any = "";

        let populateFields = [{ path: "user", select: "username" }, { path: "extension", select: 'username' }, { path: "tenant", select: 'tenant_name username ' }, { path: "lead_details", select: 'first_name last_name uuid -_id' }, { path: 'telecom_circle', select: 'name uuid -_id' }, { path: "outbound_campaign", select: "name dial_method wrap_up_time" }, { path: "inbound_campaign", select: "name wrap_up_time" }, { path: "blended_campaign", select: "name dial_method wrap_up_time" }, { path: "notes", select: "comment" }];
        if (searchParams.callstart != undefined && searchParams.callend != undefined) {
            /* let startDate = moment(new Date(searchParams.callstart)).tz(searchParams.timezone).format("YYYY-MM-DD HH:mm:ss");
             let endDate = moment(new Date(searchParams.callend)).tz(searchParams.timezone).format("YYYY-MM-DD HH:mm:ss");
             console.log("Date",startDate,endDate);
         obj = { "createdAt": { "$gte": `${startDate}`, "$lte": `${endDate}` } };
             where.push(obj);*/
            //  searchParams.timezone = "Asia/Kolkata";
            startDate = moment.tz(searchParams.callstart, searchParams.timezone);
            endDate = moment.tz(searchParams.callend, searchParams.timezone);
            // const utcDate = inputDate.add(5, 'hours');
            //obj = { "createdAt": { "$gte": `${searchParams.callstart}`, "$lte": `${searchParams.callend}` } };
            obj = { "createdAt": { "$gte": `${startDate.toDate()}`, "$lte": `${endDate}` }, user_uuid: { $ne: "" } };
            where.push(obj);


            objWC = { "createdAt": { '$gte': new Date(startDate.toDate()), '$lte': new Date(endDate) }, user_uuid: { $ne: "" } };
            // objWC = { "callstart": { '$gte': new Date( startDate.toDate() ), '$lte': new Date( endDate ) }, user_uuid: { $ne: "" } };
            whereClause.push(objWC);
        }

        //Pagination
        const perPage = Number(searchParams.limit) || 10;
        const currentPage = Number(searchParams.page) || 1;
        const skip = perPage * (currentPage - 1);
        //End

        delete searchParams.callstart;
        delete searchParams.callend;


        objectKeys = Object.keys(searchParams);
        objectValues = Object.values(searchParams);
        len = objectKeys.length;

        /*if (len == 0) {
            return this.commonDbFn.sendResponseWithCount(HttpStatus.NOT_FOUND, "Not found", 0);
        }*/

        /* for ( i = 0; i < len; i++ ) {
             filedName = objectKeys[ i ];
             filedValue = objectValues[ i ]; */
        for (let [index, objKey] of objectKeys.entries()) {
            filedName = objKey;
            filedValue = objectValues[index];
            if (filedName.includes("|")) {
                key = filedName.split("|")[0].trim();
                searchFlag = parseInt(filedName.split("|")[1].trim());
            } else {
                key = filedName;
                searchFlag = -1;
            }
            if (key === "billsecond") {
                //const [ hours, minutes, seconds ] = filedValue.split( ":" ).map( Number );
                filedValue = parseInt(filedValue);
                // filedValue = Number( filedValue );
                // console.log( typeof filedValue );
            }


            switch (searchFlag) {
                case 1: //Begins with
                    obj = { [key]: { $regex: `^${filedValue}`, $options: "i" } };
                    where.push(obj);


                    objWC = { [key]: { $regex: `^${filedValue}`, $options: "i" } };
                    whereClause.push(objWC);

                    break;
                case 2: // Contains
                    obj = { [key]: { $regex: filedValue, $options: "i" } };
                    where.push(obj);


                    objWC = { [key]: { $regex: filedValue, $options: "i" } };
                    whereClause.push(objWC);

                    break;
                case 3: // Does not contains
                    obj = { [key]: { $regex: `^((?!${filedValue}).)*$`, $options: "i" } };
                    where.push(obj);


                    objWC = { [key]: { $regex: `^((?!${filedValue}).)*$`, $options: "i" } };
                    whereClause.push(objWC);

                    break;
                case 4: // Is equal to
                    if (key === "billsecond") {
                        obj = { '$expr': { '$eq': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$eq': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else if (Array.isArray(filedValue)) {
                        obj = { [key]: { $in: filedValue } };
                        objWC = { [key]: { $in: filedValue } };
                    } else {
                        obj = { [key]: { $eq: filedValue } };
                        objWC = { [key]: { $eq: filedValue } };
                    }
                    where.push(obj);


                    whereClause.push(objWC);
                    break;
                case 5: // In not equal to
                    if (key === "billsecond") {
                        obj = { '$expr': { '$ne': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$ne': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else if (Array.isArray(filedValue)) {
                            obj = { [key]: { $nin: filedValue } };
                            objWC = { [key]: { $nin: filedValue } };
                    } else {
                        obj = { [key]: { $ne: filedValue } };
                        objWC = { [key]: { $ne: filedValue } };
                    }
                    where.push(obj);


                    whereClause.push(objWC);
                    break;
                case 6: //Ends with
                    obj = { [key]: { $regex: `${filedValue}$`, $options: "i" } };
                    where.push(obj);


                    objWC = { [key]: { $regex: `${filedValue}$`, $options: "i" } };
                    whereClause.push(objWC);

                    break;
                case 7: // Greater Than
                    if (key === "billsecond") {
                        obj = { '$expr': { '$gt': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$gt': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else {
                        obj = { [key]: { $gt: filedValue } };
                        objWC = { [key]: { $gt: filedValue } };
                    }
                    where.push(obj);


                    whereClause.push(objWC);
                    break;
                case 8: // Less Than
                    // obj = { [ key ]: { $lt: filedValue } };
                    if (key === "billsecond") {
                        obj = { '$expr': { '$lt': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$lt': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else {
                        obj = { [key]: { $lt: filedValue } };
                        objWC = { [key]: { $lt: filedValue } };
                    }
                    where.push(obj);


                    whereClause.push(objWC);
                    break;
                case 9: // Greater Or Equal Than
                    if (key === "billsecond") {
                        obj = { '$expr': { '$gte': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$gte': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else {
                        obj = { [key]: { $gte: filedValue } };
                        objWC = { [key]: { $gte: filedValue } };
                    }
                    where.push(obj);


                    whereClause.push(objWC);
                    break;
                case 10: // Less Or Equal Than
                    if (key === "billsecond") {
                        obj = { '$expr': { '$lte': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                        objWC = { '$expr': { '$lte': [{ '$toInt': '$' + key }, { '$toInt': filedValue }] } };
                    } else {
                        obj = { [key]: { $lte: filedValue } };
                        objWC = { [key]: { $lte: filedValue } };
                    }
                    where.push(obj);
                    break;

                default: //Begins with
                    obj = { [key]: { $regex: `^${filedValue}`, $options: "i" } };
                    where.push(obj);


                    objWC = { [key]: { $regex: `^${filedValue}`, $options: "i" } };
                    whereClause.push(objWC);
                    break;
            }
        }

        if (where.length == 0) {
            where = [{}];
        }

        if (searchParams.quarter_selected && searchParams.quarter_selected.replace(/\s/g, '') === "yes" &&
            searchParams.quarter_collection_name && searchParams.quarter_collection_name.replace(/\s/g, '') !== ""
        ) {
            Logger.debug(JSON.stringify(searchParams.quarter_collection_name), "Quarterly Collection Name ==> ");

            // Keys to be removed
            const keysToRemove = ['page', 'limit', 'quarter_selected', 'quarter_collection_name', 'timezone'];
            // Remove objects with specified keys
            const filteredWhereClause = whereClause.filter(obj => {
                for (const key of keysToRemove) {
                    if (key in obj) {
                        return false;
                    }
                }
                return true;
            });
            // Logger.log( `CUSTOM - filteredWhereClause ==> ${JSON.stringify( filteredWhereClause )}` );

            let quarterCollectionName = searchParams.quarter_collection_name.replace(/\s/g, '');
            const searchData = await this.cDRSArchieveSearchService.cdrsArchiveSearchData(quarterCollectionName, filteredWhereClause, perPage, skip);
            // Logger.log( `Quarterly searched data length ==> ${searchData.length}` );

            if (searchData.length > 0) {
                count = await this.cDRSArchieveSearchService.cdrsArchiveSearchCount(quarterCollectionName, filteredWhereClause);
                Logger.debug(count, "Search searchData count ==> ");
                return this.commonDbFn.sendResponseWithCount(HttpStatus.OK, searchData, count)
            } else {
                Logger.error(count, "Search searchData count ==> ");
                return this.commonDbFn.sendResponseWithCount(HttpStatus.NOT_FOUND, searchData, count)
            }
        }


        result = await this.cdrs.find({ $and: where }).limit(perPage).skip(skip).populate(populateFields).sort({ _id: -1 }).exec();

        if (result.length > 0) {
            count = await this.cdrs.find({ $and: where }).count().exec();
            Logger.debug(count, "Search result count");
            result?.map((data) => {
                data.callstart = moment.tz(new Date(data.callstart + "Z"), searchParams.timezone).format("YYYY-MM-DD HH:mm:ss");
            })
            return this.commonDbFn.sendResponseWithCount(HttpStatus.OK, result, count)
        } else {
            Logger.error(count, "Search result count");
            return this.commonDbFn.sendResponseWithCount(HttpStatus.NOT_FOUND, result, count)
        }
    }

    /*
    @Usage             : To get records based on limit,page,search
    @Param queryParams : It will contain page(default=1),limit(default=10),search
    @return Object     : Array of an object with total count of cdrs with data
    */

    async findAll(queryParams) {
        let populateFields = [{ path: "user", select: "username" }, { path: "outbound_campaign", select: "name dial_method wrap_up_time" }, { path: "inbound_campaign", select: "name wrap_up_time" }, { path: "blended_campaign", select: "name dial_method wrap_up_time" }, { path: "notes", select: "comment" }, { path: "extension", select: 'username' }, { path: "tenant", select: 'tenant_name username' }, { path: "lead_details", select: 'first_name last_name uuid -_id' }, { path: "ivr", select: 'name uuid -_id' }, { path: "ringgroup", select: 'name uuid -_id' }, { path: "call_queue", select: 'name uuid -_id' }, { path: 'telecom_circle', select: 'name uuid -_id' }];
        let searchFields = ["callstart", "caller_id_name", "destination_number", "billsecond", "direction", "disposition"];
        console.log("ksdnasdkasdsadasfafasfasfasf", queryParams)
        return this.commonDbFn.findAllWithPagination(this.cdrs, queryParams, searchFields, populateFields);
    }

    /**************** Agent & Tenant & Admin CDRs Dashboard Section *********************/

    /*
    @Usage                  : To get call data including top 10 records
    @Param loggedInUserInfo : Details of logged in user
    @return Object          : Array of an object with calls data
    */

    async getCallsData(loggedInUserInfo) {

        // console.log( "DATA OF CDRS" );
        // console.log( loggedInUserInfo );
        //Variable declarations
        let response, inboundCalls = 0, outboundCalls: any = 0, answeredCalls = 0, totalCalls = 0, totalBillseconds: any = 0, todayDate, obj = {}, acd, checkRole = {}, top10Records = [];

        todayDate = this.commonFn.getTodayDate();

        //Check Role type
        let { role, tenant_uuid, uuid } = loggedInUserInfo;


        if (role == "tenant") {
            checkRole = { tenant_uuid };
        } else if (role == "agent") {
            checkRole = { user_uuid: uuid };
        }
        //{callstart : { $regex: todayDate, $options: "i" }} == Removed
        // console.log( "DATA OF CDRS1" );
        let populateFields = [{ path: "lead_details", select: "first_name last_name uuid -_id" }];
        response = await this.cdrs.find({ $and: [checkRole] }, { tenant_uuid: 0, trunk_uuid: 0, _id: 0 }).populate(populateFields).sort({ callstart: -1 }).exec();
        // console.log( response );
        // console.log( loggedInUserInfo.timezone );
        // console.log( response[ 0 ].createdAt );
        // console.log( "response" );

        // const startDate = moment.tz( response[ 0 ].createdAt, loggedInUserInfo.timezone );
        // console.log( startDate );
        // console.log( "startDate" );
        totalCalls = response.length;
        response.map((data, i) => {
            // console.log( "SINGLE DATA" );
            //console.log( data );
            // console.log( "createdAtCDRS" + response[ i ].createdAt )
            // console.log( "queryParams.timezoneCDRS" + loggedInUserInfo.timezone )
            response[i].converted_date = moment.tz(response[i].createdAt, loggedInUserInfo.timezone).format("YYYY-MM-DD HH:mm:ss");
            response[i].callstart = moment.tz(new Date(response[i].callstart), loggedInUserInfo.timezone).format("YYYY-MM-DD HH:mm:ss");
            console.log("converted_dateCDRS" + response[i].callstart)
            inboundCalls = data.direction == "inbound" ? inboundCalls + 1 : inboundCalls;
            outboundCalls = data.direction == "outbound" ? outboundCalls + 1 : outboundCalls;
            if (data.billsecond > 0) {
                totalBillseconds = parseInt(totalBillseconds) + parseInt(data.billsecond);
                answeredCalls = answeredCalls + 1;
            }

            //Push only top 10 records
            if (i < 10) {
                top10Records.push(response[i]);
            }
            // console.log( response[ i ].converted_date );
            // console.log( "response" );
        });
        acd = totalBillseconds / answeredCalls;
        obj = totalCalls > 0 ? { totalCalls, inboundCalls, outboundCalls, answeredCalls, acd, top10Records } : "Not Found";
        return this.commonDbFn.sendResponseWithMessage(totalCalls > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND, obj);
    }

    /*
    @Usage                  : To get missed call data of last 10 records
    @Param loggedInUserInfo : Details of logged in user
    @return Object          : Array of an object with missed calls data
    */

    async getMissedCallsData(loggedInUserInfo) {
        let todayDate, checkRole: any = {}, response;
        todayDate = this.commonFn.getTodayDate();
        let populateFields = [{ path: "lead_details", select: "first_name last_name uuid -_id" }];
        //Check Role type
        let { role, tenant_uuid, uuid } = loggedInUserInfo;
        if (role == "tenant") {
            checkRole = { tenant_uuid };
        } else if (role == "agent") {
            checkRole = { user_uuid: uuid };
        }
        //{callstart : { $regex: todayDate, $options: "i" }} == Removed
        response = await this.cdrs.find({ $and: [checkRole, { call_state: "missed" }] }, { user_uuid: 0, extension_uuid: 0, tenant_uuid: 0, trunk_uuid: 0, uuid: 0, _id: 0 }).populate(populateFields).limit(10).sort({ callstart: -1 }).exec();
        return this.commonDbFn.sendResponseWithMessage(response.length > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND, response.length > 0 ? response : "Not Found");
    }

    async getIvrGroupData() {
        try {
            // Fetch data from IVR, Ring Group, and Call Queue tables based on the UUID
            const ivrData = await this.ivr.find({}, { uuid: 1, name: 1 }).exec();
            const ringGroupData = await this.ring_group.find({}, { uuid: 1, name: 1 }).exec();
            const callQueueData = await this.call_queue.find({}, { uuid: 1, name: 1 }).exec();

            // Structure the output
            const result = {
                ivr: ivrData,
                ringGroup: ringGroupData,
                callQueue: callQueueData,
            };

            // return result;
            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, result);
        } catch (error) {
            throw new Error(`Error fetching IVR, Ring Group, and Call Queue data: ${error.message}`);
        }
    }

    // async zohoadvancedSearch ( queryParams ) {

    //     console.log("Coming for fetch data");
    //     console.log(queryParams);

    //     let { mobile, phone, zoho_user_id } = queryParams;


    //     let response = await this.cdrs
    //     .find({
    //         $or: [
    //           { destination_number: phone },
    //           { sip_user: phone },
    //           { destination_number: mobile },
    //           { sip_user: mobile },
    //           // Add more conditions if needed
    //         ],
    //         // is_readed: "1",
    //       })
    //    .sort({ callstart: -1 })
    //    .limit(10)
    //    .exec();
    //        // Determining the HTTP status code based on the response length
    //    let statusCode = response.length > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND;
    //        // Returning the response along with the status code
    //    console.log("response");
    //    console.log(response);
    //    return this.commonDbFn.sendResponseWithMessage(statusCode, response);

    // }

    async zohoadvancedSearch(queryParams) {

        // console.log( "Coming for fetch data" );
        // console.log( queryParams );

        let { mobile, phone, tenant_url } = queryParams;
        let or;
        let tenant_response = await this.tenant.find({ domain: tenant_url }).select('uuid').exec();
        // console.log( tenant_response );
        // console.log( tenant_response[ 0 ].uuid )

        if (phone && phone.trim() !== '' && mobile && mobile.trim() !== '') {
            or = [
                { destination_number: phone },
                { sip_user: phone },
                { destination_number: mobile },
                { sip_user: mobile }
            ]
        } else if (phone && phone.trim() !== '' && mobile.trim() == '') {
            or = [
                { destination_number: phone },
                { sip_user: phone }
            ]
        } else if (mobile && mobile.trim() !== '' && phone.trim() == '') {
            or = [
                { destination_number: mobile },
                { sip_user: mobile }
            ]
        }


        let response = await this.cdrs
            .find({
                // $or: [
                //     { destination_number: phone },
                //     { sip_user: phone },
                //     { destination_number: mobile },
                //     { sip_user: mobile },
                // ],
                $or: or,
                $and: [
                    { tenant_uuid: tenant_response[0].uuid }
                ],
                // is_readed: "1",
            })
            .sort({ callstart: -1 })
            .limit(10)
            .exec();
        // Determining the HTTP status code based on the response length
        let statusCode = response.length > 0 ? HttpStatus.OK : HttpStatus.NOT_FOUND;
        // Returning the response along with the status code
        // console.log( "response" );
        // console.log( response );
        return this.commonDbFn.sendResponseWithMessage(statusCode, response);

    }
    async checkDispoCount(destinationNumber: any) {
        try {
            //Variable declaration
            let result1, sevenDayConditionCount, oneInThreeDayConditionCount, sevenInSevenDayConditionCount, dispoFlag = 0;

            result1 = await this.cdrs.find({ destination_number: destinationNumber, hangup_cause: { $ne: '' } }, { _id: 0 }).exec();
            sevenDayConditionCount = await this.checkSevenDaysDispo(destinationNumber);
            sevenInSevenDayConditionCount = await this.checkSevenInSevenDaysDispo(destinationNumber);
            oneInThreeDayConditionCount = await this.checkOneInThreeDaysDispo(destinationNumber);
            if (sevenDayConditionCount > 0 || sevenInSevenDayConditionCount > 7 || oneInThreeDayConditionCount > 0) {
                dispoFlag = 1;
            }

            return this.commonDbFn.sendResponseWithMessage(HttpStatus.OK, dispoFlag, `Dispostion count find successfully`);

        } catch (error) {
            console.error('Error in checkDispoCount:', error);
            throw new Error('Failed to check dispo count');
        }
    }

    async checkSevenDaysDispo(destinationNumber) {
        try {
            const validCodes = ['RPC', 'RPCP', 'PAYM'];
            const dispositionCursor: any = await this.disposition.find({ code: { $in: validCodes } });
            const dispositionUUIDs = dispositionCursor.map(doc => doc.disposition_uuid);
            const dispositionUUIDsSet = new Set(dispositionUUIDs);

            const currentTime = new Date();
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
            const sevenDaysAgoISO = moment(sevenDaysAgo).format('YYYY-MM-DD HH:mm:ss');
            const currentTimeISO = moment(currentTime).format('YYYY-MM-DD HH:mm:ss');

            const carsCursor = await this.cdrs.find({
                destination_number: destinationNumber,
                callstart: {
                    $gte: sevenDaysAgoISO,
                    $lte: currentTimeISO,
                },
            });
            let matchingCount = 0;
            carsCursor.forEach(car => {
                if (dispositionUUIDsSet.has(car.hangup_cause)) {
                    matchingCount++;
                }
            });

            return matchingCount;
        } catch (error) {
            console.error('Error in checkSevenDaysDispo:', error);
            throw new Error('Failed to check seven days dispo');
        }
    }

    async checkSevenInSevenDaysDispo(destinationNumber) {
        try {
            const validCodes = ['WNUM', 'LM', 'MNLM', 'NC', 'OPCA'];
            const dispositionCursor: any = await this.disposition.find({ code: { $in: validCodes } });
            const dispositionUUIDs = await dispositionCursor.map(doc => doc.disposition_uuid);
            const dispositionUUIDsSet = new Set(dispositionUUIDs);

            const currentTime = new Date();
            const sevenDaysAgo = new Date();
            sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
            const sevenDaysAgoISO = moment(sevenDaysAgo).format('YYYY-MM-DD HH:mm:ss');
            const currentTimeISO = moment(currentTime).format('YYYY-MM-DD HH:mm:ss');
            const carsCursor = await this.cdrs.find({
                destination_number: destinationNumber,
                callstart: {
                    $gte: sevenDaysAgoISO,
                    $lte: currentTimeISO,
                },
            });

            let matchingCount = 0;
            carsCursor.forEach(car => {
                if (dispositionUUIDsSet.has(car.hangup_cause)) {
                    matchingCount++;
                }
            });

            return matchingCount;
        } catch (error) {
            console.error('Error in checkSevenInSevenDaysDispo:', error);
            throw new Error('Failed to check seven in seven days dispo');
        }
    }

    async checkOneInThreeDaysDispo(destinationNumber) {
        try {
            const validCodes = ['MACH', 'MDLV', 'MUND'];
            const dispositionCursor: any = await this.disposition.find({ code: { $in: validCodes } });
            const dispositionUUIDs = await dispositionCursor.map(doc => doc.disposition_uuid);
            const dispositionUUIDsSet = new Set(dispositionUUIDs);

            const currentTime = new Date();
            const threeDaysAgo = new Date();
            threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

            const threeDaysAgoPDT = moment(threeDaysAgo).tz('America/Los_Angeles').format('YYYY-MM-DD HH:mm:ss');
            const currentTimePDT = moment(currentTime).tz('America/Los_Angeles').format('YYYY-MM-DD HH:mm:ss');

            const carsCursor = await this.cdrs.find({
                destination_number: destinationNumber,
                callstart: {
                    $gte: threeDaysAgoPDT,
                    $lte: currentTimePDT,
                }
            });
            let matchingCount = 0;
            carsCursor.forEach(car => {
                if (dispositionUUIDsSet.has(car.hangup_cause)) {
                    matchingCount++;
                }
            });

            return matchingCount;
        } catch (error) {
            console.error('Error in checkOneInThreeDaysDispo:', error);
            throw new Error('Failed to check one in three days dispo');
        }
    }
}
