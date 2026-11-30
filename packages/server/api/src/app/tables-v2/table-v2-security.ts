import { Permission } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { ProjectResourceType } from '../core/security/authorization/common'
import { securityAccess } from '../core/security/authorization/fastify-security'

function read(): ProjectRouteSecurity {
    return securityAccess.project([PrincipalType.USER, PrincipalType.ENGINE, PrincipalType.SERVICE], Permission.READ_TABLE, { type: ProjectResourceType.QUERY })
}

function write(): ProjectRouteSecurity {
    return securityAccess.project([PrincipalType.USER, PrincipalType.ENGINE, PrincipalType.SERVICE], Permission.WRITE_TABLE, { type: ProjectResourceType.QUERY })
}

export const tableV2Security = {
    read,
    write,
}

type ProjectRouteSecurity = ReturnType<typeof securityAccess.project>
