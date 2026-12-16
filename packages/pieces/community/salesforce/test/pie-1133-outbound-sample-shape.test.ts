import { XMLParser } from 'fast-xml-parser'
import { describe, expect, it } from 'vitest'
import '../../../../pieces/community/salesforce/src/index'
import { newOutboundMessage } from '../../../../pieces/community/salesforce/src/lib/trigger/new-outbound-message'
import { webhookContext, webhookTrigger } from './support/context'

const trigger = webhookTrigger(newOutboundMessage)
const propsValue = { setup: undefined }

const DELIVERY = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
 <soapenv:Body>
  <notifications xmlns="http://soap.sforce.com/2005/09/outbound">
   <OrganizationId>00Dxx0000001gEREAY</OrganizationId>
   <ActionId>04kxx0000000007EAA</ActionId>
   <SessionId>00Dxx0000001gER!AQcAQH0dMHZfz972_fL234234_tL2F0M567657_o.6T4x3O3O2_E_i_j_k_l_m_n_o_p</SessionId>
   <EnterpriseUrl>https://yourInstance.salesforce.com/services/Soap/c/56.0/00Dxx0000001gER</EnterpriseUrl>
   <PartnerUrl>https://yourInstance.salesforce.com/services/Soap/u/56.0/00Dxx0000001gER</PartnerUrl>
   <Notification>
    <Id>04lxx0000000007EAA</Id>
    <sObject xsi:type="sf:Account" xmlns:sf="urn:sobject.enterprise.soap.sforce.com">
     <sf:Id>001xx000003D8i1AAC</sf:Id>
     <sf:Name>New Account From Webhook</sf:Name>
    </sObject>
   </Notification>
  </notifications>
 </soapenv:Body>
</soapenv:Envelope>`

function leafPaths({ value, prefix = '' }: { value: unknown, prefix?: string }): string[] {
    if (value !== null && typeof value === 'object') {
        return Object.entries(value).flatMap(([k, v]) => leafPaths({ value: v, prefix: prefix ? `${prefix}.${k}` : k }))
    }
    return [prefix]
}

describe('Salesforce New Outbound Message - mock data vs. runtime output', () => {
    it('offers only field paths in its sample data that a real run of the same notification has', async () => {
        const output = await trigger.run(webhookContext<Props>({ propsValue, body: DELIVERY }))
        expect(output).toHaveLength(1)
        const runtimePaths = leafPaths({ value: output[0] })
        const samplePaths = leafPaths({ value: newOutboundMessage.sampleData })
        console.log('RUNTIME', JSON.stringify(runtimePaths), 'SAMPLE', JSON.stringify(samplePaths.slice(0, 6)))
        expect(samplePaths.filter((p) => !runtimePaths.includes(p))).toEqual([])
    })

    it('offers the same paths when the server already parsed the text/xml body', async () => {
        const body = JSON.parse(JSON.stringify(new XMLParser({ processEntities: false }).parse(DELIVERY)))
        const output = await trigger.run(webhookContext<Props>({ propsValue, body }))
        expect(output).toHaveLength(1)
        const runtimePaths = leafPaths({ value: output[0] })
        expect(leafPaths({ value: newOutboundMessage.sampleData }).filter((p) => !runtimePaths.includes(p))).toEqual([])
    })
})

type Props = typeof newOutboundMessage.props
