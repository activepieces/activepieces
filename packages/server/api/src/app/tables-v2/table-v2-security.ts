import { Permission } from '@activepieces/core-utils'
import { ActivepiecesError, ErrorCode, PrincipalType } from '@activepieces/shared'
import { ProjectResourceType } from '../core/security/authorization/common'
import { securityAccess } from '../core/security/authorization/fastify-security'

function read(): ProjectRouteSecurity {
    return securityAccess.project([PrincipalType.USER, PrincipalType.ENGINE, PrincipalType.SERVICE], Permission.READ_TABLE, { type: ProjectResourceType.QUERY })
}

function write(): ProjectRouteSecurity {
    return securityAccess.project([PrincipalType.USER, PrincipalType.ENGINE, PrincipalType.SERVICE], Permission.WRITE_TABLE, { type: ProjectResourceType.QUERY })
}

function writeAsUser(): ProjectRouteSecurity {
    return securityAccess.project([PrincipalType.USER], Permission.WRITE_TABLE, { type: ProjectResourceType.QUERY })
}

function assertOnlyUsersChooseIds({ callerIsUser, choosesIds, idOwner }: AssertOnlyUsersChooseIdsParams): void {
    if (!callerIsUser && choosesIds) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: `Only signed-in users can choose the id of ${idOwner}.` },
        })
    }
}

export const tableV2Security = {
    read,
    write,
    writeAsUser,
    assertOnlyUsersChooseIds,
}

type ProjectRouteSecurity = ReturnType<typeof securityAccess.project>

type AssertOnlyUsersChooseIdsParams = {
    callerIsUser: boolean
    choosesIds: boolean
    idOwner: 'a record' | 'an option'
}
