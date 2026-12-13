import { XMLParser } from 'fast-xml-parser'
import { describe, expect, it } from 'vitest'
import '../src/index'
import { newOutboundMessage } from '../src/lib/trigger/new-outbound-message'
import { isObject, webhookContext, webhookTrigger } from './support/context'

const trigger = webhookTrigger(newOutboundMessage)

const DELIVERY = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE soapenv:Envelope [<!ENTITY custom "EXPANDED">]>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">
 <soapenv:Body>
  <notifications xmlns="http://soap.sforce.com/2005/09/outbound">
   <Notification>
    <Id>04lxx0000000007EAA</Id>
    <sObject xmlns:sf="urn:sobject.enterprise.soap.sforce.com">
     <sf:Name>Acme &amp; Sons &lt;EU&gt; &quot;Ltd&quot; &apos;s &#169; &#x20AC;</sf:Name>
     <sf:Description>literal &amp;lt; stays &amp;custom; &custom;</sf:Description>
    </sObject>
   </Notification>
  </notifications>
 </soapenv:Body>
</soapenv:Envelope>`

const EXPECTED = {
    'sf:Name': 'Acme & Sons <EU> "Ltd" \'s © €',
    'sf:Description': 'literal &lt; stays &custom; &custom;',
}

async function firstSObject({ body }: { body: unknown }): Promise<unknown> {
    const serialized: unknown = JSON.parse(JSON.stringify({ body }))
    const output = await trigger.run(webhookContext<Props>({ propsValue: { setup: undefined }, body: isObject(serialized) ? serialized['body'] : null }))
    const run = output[0]
    const notification = Array.isArray(run) ? run[0] : undefined
    return isObject(notification) ? notification['sObject'] : undefined
}

describe('Salesforce New Outbound Message decodes XML escapes', () => {
    it('decodes standard and numeric entities once for a raw string delivery, without DOCTYPE expansion', async () => {
        expect(await firstSObject({ body: DELIVERY })).toMatchObject(EXPECTED)
    })

    it('decodes the same entities for a body the server already parsed', async () => {
        const parsed: unknown = new XMLParser({ processEntities: false }).parse(DELIVERY)
        expect(await firstSObject({ body: parsed })).toMatchObject(EXPECTED)
    })
})

type Props = typeof newOutboundMessage.props
