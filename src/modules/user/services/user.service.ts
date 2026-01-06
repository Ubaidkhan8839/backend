import { HttpStatus, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { getMethod, putMethod } from "src/global_constant";
import { CommonDBFunctions } from "src/modules/common/common_db_functions";
import { CommonFunctions } from "src/modules/common/common_functions";
import { CreateUserDto } from "../dto/create-user.dto";
import { UserDocument, UserSchema } from "../schema/user.schema";
import { ExtensionDocument, ExtensionSchema } from "src/modules/extension/schema/extension.schema";
import { LogoutUserDto } from "../dto/logout-user.dto";
import { TenantDocument, TenantSchema } from "src/modules/tenant/schema/tenant.schema";
import { ManagerDocument, ManagerSchema } from "src/modules/manager/schema/manager.schema";
import { LicenseDocument, LicenseSchema } from "src/modules/master-admin/schema/license.schema";

@Injectable()

export class UserService {

    /*
    @Usage              : To load user schema and other libraries
    @Param @InjectModel : It will load user schema
    @Param commonFn     : To use common created function
    @Param commonDbFn   : To use commonly created mongoDB functions
    @return Object      : [user,commonFn,commonDbFn]
    */

    constructor(
        @InjectModel( UserSchema.name ) private readonly user: Model<UserDocument>,
        @InjectModel( ExtensionSchema.name ) private readonly extension: Model<ExtensionDocument>,
        @InjectModel( TenantSchema.name ) private readonly tenant: Model<TenantDocument>,
        @InjectModel( ManagerSchema.name ) private readonly manager: Model<ManagerDocument>,
        @InjectModel( LicenseSchema.name ) private license: Model<LicenseDocument>,
        private readonly commonDbFn: CommonDBFunctions,
        private readonly commonFn: CommonFunctions

    ) { }

    /*
    @Usage                 : First it will check whether given domain exist or not , if not then new tenant will be created else it will throw error
    @Param createTenantDto : Request paramter that we set into dto
    @return Object         : Success / Error
    */

    //    async create(createUserDto: CreateUserDto) {
    //         const { username, tenant_uuid, email , role } = createUserDto;
    //         let andQuery = [{ tenant_uuid }];
    //         let orQuery = [{ email }, { username }];
    //         let where = { andQuery, orQuery };
    //         createUserDto.password = this.commonFn.encode(createUserDto.password);
    //         let logMessages = {
    //             logErrorMsg: "User / Email already exist \n",
    //             logSuccessMsg: "User created successfully \n"
    //         }

    // 	if (role == "manager") {
    //             //Fetch tenant of manager
    //             let tenantInfo;
    //             tenantInfo = await this.manager.findOne({ uuid: tenant_uuid }, { tenant_uuid: 1 }).exec();
    //             createUserDto.tenant_uuid = tenantInfo.tenant_uuid;
    //         }
    //         createUserDto.manager_uuid = tenant_uuid;
    //         return this.commonDbFn.findAndInsert(this.user, where, createUserDto, JSON.stringify(logMessages), "and_with_or");
    //     }

    async create ( createUserDto: CreateUserDto ) {
        const { username, tenant_uuid, email, role, zoho_user_id  } = createUserDto;
        console.log("createUserDto",createUserDto)
        let andQuery = [ { tenant_uuid } ];
        let orQuery;
        if ( zoho_user_id != '') {
            orQuery = [ { email }, { username }, { zoho_user_id } ];
        } else {
            orQuery = [ { email }, { username } ];
        }
        
        let where = { andQuery, orQuery };
        createUserDto.password = this.commonFn.encode( createUserDto.password );
        let logMessages = {
            logErrorMsg: "User / Email already exist \n",
            logSuccessMsg: "User created successfully \n"
        };

        // Fetch license details to get the available seats
        let licenseDetails = await this.license.find( {}, { seats: 1 } ).exec();
        // console.log( licenseDetails );
        // console.log( "=============licenseDetails========" );

        // Check if license details are fetched successfully
        if ( licenseDetails && licenseDetails.length > 0 ) {
            let availableSeats: any = licenseDetails[ 0 ].seats;

            // Check if there are available seats for user creation
            if ( availableSeats === 0 ) {
                // No available seats, return error
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.CONFLICT, `You are not allowed to create users` );
            }

            // Check the number of users in the table
            const userCount = await this.user.countDocuments( where ).exec();
            // console.log( userCount );
            // console.log( "-------------userCount=======" );

            // Check if user count exceeds the available seats
            if ( userCount >= availableSeats ) {
                // Return error if user count exceeds available seats
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.CONFLICT, `You are not allowed to create users` );
            }

            // Proceed with user creation
            if ( role == "manager" ) {
                //Fetch tenant of manager
                let tenantInfo;
                tenantInfo = await this.manager.findOne( { uuid: tenant_uuid }, { tenant_uuid: 1 } ).exec();
                createUserDto.tenant_uuid = tenantInfo.tenant_uuid;
            }
            createUserDto.manager_uuid = tenant_uuid;
            return this.commonDbFn.findAndInsert( this.user, where, createUserDto, JSON.stringify( logMessages ), "and_with_or" );
        } else {
            // Error fetching license details
            return this.commonDbFn.sendResponseWithMessage( HttpStatus.CONFLICT, `Error fetching license details` );
        }
    }


    /*
    @Usage             : To get records based on limit,page,search
    @Param queryParams : It will contain page(default=1),limit(default=10),search
    @return Object     : Array of an object with total count of users with data
    */

    async findAll ( queryParams ) {
        let searchFields = [ "username", "recording", "email" ];
        let populateFields = [ { path: "user_roles", select: "name" }, { path: "tenant", select: 'tenant_name username' }, { path: "user_group", select: 'name' }, { path: "default_extension_detail", select: "username -_id -uuid" } ];
        return this.commonDbFn.findAllWithPagination( this.user, queryParams, searchFields, populateFields );
    }

    /*
    @Usage             : To get campaigns based on username
    @Param queryParams : It will contain user's username
    @return Object     : Array of an object with total count of allowed campaigns
    */

    async findAllowedCampaigns ( queryParams ) {
        console.log("queryParamsqueryParams",queryParams.username);

        const user = await this.user.findOne( { username: queryParams.username} ).exec();
        console.log("usererere",user);
        return user.allowed_campaign;
        // return this.commonDbFn.findAllWithPagination( this.user, queryParams, searchFields, populateFields );
    }

    /*
    @Usage          : To get single user record based on uuid
    @Param uuid     : Search user by uuid
    @return Object  : Result of user
    */

    async findOne ( uuid: string ) {
        const user = await this.user.findOne( { uuid } ).exec();
        if ( user == null ) {
            Logger.error( `User not found by uuid : ${uuid} \n`, getMethod ); throw new NotFoundException( { statusCode: HttpStatus.NOT_FOUND, message: "User not found" } )
        }
        Logger.debug( `User success fetched by uuid : ${uuid} \n` );
        user.password = await this.commonFn.decode( user.password );
        return this.commonDbFn.sendResponseWithMessage( HttpStatus.OK, user );
    }

    /*
    @Usage                     : Check user which comes in request for update already exist or not with given tenant_uuid, if not it will update else it will throw error
    @Param uuid                : Update user by uuid
    @Param updateTenantDto     : Request parameters for update
    @return Object             : Success / Error
    */

    async update ( uuid: string, createUserDto: CreateUserDto ) {

        const { username, tenant_uuid, email, default_extension, role, campaign_uuid } = createUserDto;
        console.log("createUserDto",createUserDto)
        const getUserData = await this.user.findOne( { uuid } ).exec();

        if ( getUserData?.username != username ) {
            const checkUserExist = await this.user.find( { $and: [ { username, tenant_uuid } ] } ).count().exec();
            if ( checkUserExist > 0 ) {
                Logger.error( "User already exist \n", putMethod );
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.CONFLICT, `User already exist` );
            }
        }
        if ( getUserData?.email != email ) {
            const checkEmailExist = await this.user.findOne( { email } ).count().exec();
            if ( checkEmailExist > 0 ) {
                Logger.error( "Email already exist \n", putMethod );
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.CONFLICT, `Email already exist` );
            }
        }

        if ( role == "manager" ) {
            //Fetch tenant of manager
            let tenantInfo;
            tenantInfo = await this.manager.findOne( { uuid: tenant_uuid }, { tenant_uuid: 1 } ).exec();
            createUserDto.tenant_uuid = tenantInfo.tenant_uuid;
        }
        createUserDto.manager_uuid = tenant_uuid;

        createUserDto.password = this.commonFn.encode( createUserDto.password );
        let logMessages = {
            logErrorMsg: `User not found by uuid : ${uuid} \n`,
            logSuccessMsg: `User updated successfully by uuid : ${uuid} \n`
        }
        let response = await this.commonDbFn.update( this.user, uuid, createUserDto, JSON.stringify( logMessages ) );

        if ( response.statusCode == 404 ) { return response; }

        //Update is_assigned to 0[Because extension is now bind with this user, no need to show that extension to other users under same tenant]

        //Check extension has been changed or not
        if ( getUserData?.default_extension != default_extension ) {

            try {
                let logMessages = {
                    logErrorMsg: `User not found by uuid : ${uuid} \n`,
                    logSuccessMsg: `Extension flag is_assigned updated successfully by uuid : ${uuid} \n`
                }
                await this.extension.updateOne( { uuid: getUserData?.default_extension }, { is_assigned: "1" } ); // Make old extension available to other users
                let result = await this.extension.updateOne( { uuid: default_extension }, { is_assigned: "0" } );
                if ( result.matchedCount == 0 && result.modifiedCount == 0 ) {
                    Logger.error( logMessages.logErrorMsg, putMethod );
                }
                Logger.debug( logMessages.logSuccessMsg );
            } catch ( err ) {
                Logger.error( `Unable to update extension`, err.message );
            }
        }

        return response;
    }

    /*
    @Usage         : To update status of user[Active/Inactive]
    @Param uuid    : uuid of user
    @Param body    : Contains update body
    @return Object : Success / Error
    */

    async patch ( uuid: string, body, request = "" ) {
        let logMessages = {
            logErrorMsg: `User not found by uuid : ${uuid} \n`,
            logSuccessMsg: `User status updated successfully by uuid : ${uuid} \n`
        }
        if ( request == "logout" ) {
            body.callkit_token = "";
        }
        return this.commonDbFn.update( this.user, uuid, body, JSON.stringify( logMessages ) );
    }

    /*
    @Usage         : Delete single or multiple user using uuid
    @Param uuid    : To delete single user pass one uuid , for multiple pass comma separated uuids without space
    @return Object : Success / Error
    */

    async remove ( uuid: string ) {
        let logMessages = {
            logErrorMsg: `User not exist by uuid : ${uuid} \n`,
            logSuccessMsg: `User deleted successfully by uuid : ${uuid} \n`
        }
        return this.commonDbFn.delete( this.user, { uuid }, JSON.stringify( logMessages ) );
    }

    /*
    @Usage              : To search users using advanced search
    @Param searchParams : Contains search paramaters
    @return Object      : Array of an object with total count of users with data
    */

    async advancedSearch ( searchParams ) {
        let populateFields = [ { path: "user_roles", select: "name" }, { path: "tenant", select: 'tenant_name username' }, { path: "user_group", select: 'name' }, { path: "default_extension_detail", select: "username -_id -uuid" } ];
        return this.commonDbFn.advancedSearch( this.user, searchParams, populateFields );
    }

    /*
    @Usage  : List all users having extension type = 1
    @Method : GET
    @return : Array of an object with total count of users with data
    */

    async getExternalOnly ( queryParam ) {
        console.log( queryParam );
        const { tenant_uuid } = queryParam;
        let result = await this.user.find( { tenant_uuid, extension_type: 1 }, { username: 1, uuid: 1, _id: 0 } ).exec();
        return this.commonDbFn.sendResponseWithMessage( HttpStatus.OK, result );
    }

    /*********************** For Mobile **********************/

    async logoutUser ( logoutUserDto: LogoutUserDto ) {
        try {
            const { username, domain } = logoutUserDto;
            let tenant_uuid = await this.tenant.findOne( { domain }, { uuid: 1, _id: 0 } ).exec();
            if ( tenant_uuid == null ) {
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.NOT_FOUND, `Please enter valid domain` );
            }
            let response = await this.user.updateOne( { username, tenant_uuid: tenant_uuid.uuid }, { is_logged_in_mobile: "1", callkit_token: "" } ).exec();
            if ( response.matchedCount == 0 && response.modifiedCount == 0 ) {
                Logger.error( `Check your domain and username \n`, putMethod );
                return this.commonDbFn.sendResponseWithMessage( HttpStatus.NOT_FOUND, `Please enter valid credentials` );
            }
            Logger.debug( `You are logged out from the Account \n`, putMethod );
            return this.commonDbFn.sendResponseWithMessage( HttpStatus.OK, `You are logged out from the Account` );

        } catch ( error ) {
            Logger.error( `Unable to logout user`, error.message );
        }
    }

    /*********************** For zoho **********************/

    /*async loginzohoUser ( zoho_user_id: string ) {
        console.log( zoho_user_id );
        console.log( "coming" );
        const users = await this.user.findOne( { zoho_user_id }, { username: 1, email: 1, password: 1, zoho_user_id: 1, tenant_uuid: 1 } ).exec();
        console.log( users );
        const extension = await this.extension.findOne( { tenant_uuid: users.tenant_uuid }, { device_name: 1, username: 1, password: 1, tenant_uuid: 1 } ).exec();
        console.log( extension );
        const tenant: any = await this.tenant.findOne( { uuid: users.tenant_uuid }, { tenant_name: 1, username: 1, domain: 1, uuid: 1 } ).populate( [ { path: "roles", select: "-_id" }, { path: "timezone", select: 'timezone_name' } ] ).exec();
        console.log( tenant );
        let decryptPassword = this.commonFn.decode( extension.password );
        return {
            username: extension.device_name,
            password: decryptPassword,
            domain: tenant.domain,
        };
    }*/

    async loginzohoUser ( zoho_user_id: string ) {
        console.log( zoho_user_id );
        console.log( "coming" );
        const users = await this.user.findOne( { zoho_user_id }, { username: 1, email: 1, password: 1, zoho_user_id: 1, tenant_uuid: 1 } ).exec();
        console.log( users );
        const extension = await this.extension.findOne( { tenant_uuid: users.tenant_uuid }, { device_name: 1, username: 1, password: 1, tenant_uuid: 1 } ).exec();
        console.log( extension );
        const tenant: any = await this.tenant.findOne( { uuid: users.tenant_uuid }, { tenant_name: 1, username: 1, domain: 1, uuid: 1 } ).populate( [ { path: "roles", select: "-_id" }, { path: "timezone", select: 'timezone_name' } ] ).exec();
        console.log( tenant );
        const allextension = await this.extension.find( { tenant_uuid: users.tenant_uuid, status: '0' }, { device_name: 1, username: 1, password: 1, tenant_uuid: 1, status: 1 } ).exec();
        //console.log( allextension );

        // const filteredExtensions = allextension.filter((ext) => ext._id.toString() !== extension._id.toString());

        const fieldsToInclude = [ 'device_name', 'username', 'tenant_uuid' ];

        // Filter out extension data from allextension array
        const filteredExtensions = allextension
            .filter( ( ext ) => ext._id.toString() !== extension._id.toString() )
            .map( ( ext ) => {
                // Extract only the specified fields from each element
                const filteredExt = {};
                fieldsToInclude.forEach( ( field ) => {
                    filteredExt[ field ] = ext[ field ];
                } );
                return filteredExt;
            } );

        //console.log( filteredExtensions );


        let decryptPassword = this.commonFn.decode( extension.password );
        return {
            username: extension.device_name,
            password: decryptPassword,
            domain: tenant.domain,
            allextension: filteredExtensions,
        };
    }

}
