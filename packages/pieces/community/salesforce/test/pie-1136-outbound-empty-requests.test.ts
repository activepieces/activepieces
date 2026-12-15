import { XMLParser } from 'fast-xml-parser'
import { describe, expect, it } from 'vitest'
import '../src/index'
import { newOutboundMessage } from '../src/lib/trigger/new-outbound-message'
import { isObject, webhookContext, webhookTrigger } from './support/context'

const trigger = webhookTrigger(newOutboundMessage)

const SALESFORCE_DELIVERY = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
 <soapenv:Body>
  <notifications xmlns="http://soap.sforce.com/2005/09/outbound">
   <OrganizationId>00Dxx0000001gEREAY</OrganizationId>
   <ActionId>04kxx0000000007EAA</ActionId>
   <SessionId xsi:nil="true"/>
   <EnterpriseUrl>https://acme.my.salesforce.com/services/Soap/c/62.0/00Dxx0000001gER</EnterpriseUrl>
   <PartnerUrl>https://acme.my.salesforce.com/services/Soap/u/62.0/00Dxx0000001gER</PartnerUrl>
   <Notification>
    <Id>04lxx0000000007EAA</Id>
    <sObject xsi:type="sf:Account" xmlns:sf="urn:sobject.enterprise.soap.sforce.com">
     <sf:Id>001xx000003DGRHAA4</sf:Id>
     <sf:Name>Acme</sf:Name>
    </sObject>
   </Notification>
   <Notification>
    <Id>04lxx0000000008EAA</Id>
    <sObject xsi:type="sf:Account" xmlns:sf="urn:sobject.enterprise.soap.sforce.com">
     <sf:Id>001xx000003DGRIAA4</sf:Id>
     <sf:Name>Globex</sf:Name>
    </sObject>
   </Notification>
  </notifications>
 </soapenv:Body>
</soapenv:Envelope>`

const SINGLE_DELIVERY = SALESFORCE_DELIVERY.replace(/<Notification>\s*<Id>04lxx0000000008EAA<\/Id>[\s\S]*?<\/Notification>/, '')

function serverParsed({ xml }: { xml: string }): unknown {
    return new XMLParser({ processEntities: false }).parse(xml)
}

async function deliver({ body }: { body: unknown }): Promise<{ runs: number, firstPayload: unknown }> {
    const serialized: unknown = JSON.parse(JSON.stringify({ body: body ?? null }))
    const output = await trigger.run(webhookContext<Props>({ propsValue: { setup: undefined }, body: isObject(serialized) ? serialized['body'] : null }))
    return { runs: output.length, firstPayload: output[0] }
}

function notificationIds({ payload }: { payload: unknown }): unknown[] {
    return Array.isArray(payload) ? payload.map((notification) => (isObject(notification) ? notification['Id'] : undefined)) : []
}

describe('Salesforce New Outbound Message - requests without notifications', () => {
    it('starts no run for requests that carry no Salesforce notification', async () => {
        const probes = {
            jsonHealthCheck: await deliver({ body: {} }),
            textPing: await deliver({ body: 'ping' }),
            emptyBody: await deliver({ body: '' }),
            unrelatedXml: await deliver({ body: serverParsed({ xml: '<ping><from>uptime-monitor</from></ping>' }) }),
            unrelatedXmlString: await deliver({ body: '<ping><from>uptime-monitor</from></ping>' }),
            emptyGet: await deliver({ body: undefined }),
        }
        expect(Object.fromEntries(Object.entries(probes).map(([k, v]) => [k, v.runs]))).toEqual({
            jsonHealthCheck: 0,
            textPing: 0,
            emptyBody: 0,
            unrelatedXml: 0,
            unrelatedXmlString: 0,
            emptyGet: 0,
        })
    })

    it('starts one run carrying the notifications for a genuine Salesforce delivery parsed by the server (text/xml)', async () => {
        const result = await deliver({ body: serverParsed({ xml: SALESFORCE_DELIVERY }) })
        expect(result.runs).toBe(1)
        expect(notificationIds({ payload: result.firstPayload })).toEqual(['04lxx0000000007EAA', '04lxx0000000008EAA'])
    })

    it('starts the same run for the delivery given as a raw string', async () => {
        const result = await deliver({ body: SALESFORCE_DELIVERY })
        expect(result.runs).toBe(1)
        expect(notificationIds({ payload: result.firstPayload })).toEqual(['04lxx0000000007EAA', '04lxx0000000008EAA'])
    })

    it('wraps a single Notification in an array of one', async () => {
        const result = await deliver({ body: serverParsed({ xml: SINGLE_DELIVERY }) })
        expect(result.runs).toBe(1)
        expect(notificationIds({ payload: result.firstPayload })).toEqual(['04lxx0000000007EAA'])
    })
})

type Props = typeof newOutboundMessage.props
