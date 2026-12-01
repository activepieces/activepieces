// Example deliveries from https://docs.argorant.com/docs/guides/webhooks
/* eslint-disable */
export const SAMPLES: Record<string, Record<string, unknown>> = {
  "reply.positive": {
    "event": "reply.positive",
    "delivery_id": "8842",
    "created_at": "2026-11-07T09:15:03+00:00",
    "data": {
      "classification": "positive",
      "lead_email": "maya.chen@linfieldsystems.example",
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "subject": "Re: Quick question, Maya",
      "snippet": "Happy to talk. Does Thursday 10:00 work?",
      "reply_id": "c4e1a9b2-6d3f-4a7e-9b1c-2f8d0e5a7c63",
      "lead_id": "0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f",
      "received_at": "2026-11-07T09:14:01.482113+00:00"
    }
  },
  "reply.received": {
    "event": "reply.received",
    "delivery_id": "8841",
    "created_at": "2026-11-07T09:14:03+00:00",
    "data": {
      "classification": null,
      "lead_email": "maya.chen@linfieldsystems.example",
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "subject": "Re: Quick question, Maya",
      "snippet": "Happy to talk. Does Thursday 10:00 work?",
      "reply_id": "c4e1a9b2-6d3f-4a7e-9b1c-2f8d0e5a7c63",
      "lead_id": "0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f",
      "received_at": "2026-11-07T09:14:01.482113+00:00"
    }
  },
  "email.bounced": {
    "event": "email.bounced",
    "delivery_id": "8843",
    "created_at": "2026-11-07T09:16:03+00:00",
    "data": {
      "lead_email": "maya.chen@linfieldsystems.example",
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "subject": "Quick question, Maya"
    }
  },
  "email.unsubscribed": {
    "event": "email.unsubscribed",
    "delivery_id": "8844",
    "created_at": "2026-11-07T09:17:03+00:00",
    "data": {
      "classification": "unsubscribe",
      "lead_email": "maya.chen@linfieldsystems.example",
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "subject": "",
      "snippet": "",
      "source": "unsubscribe_link"
    }
  },
  "campaign.paused": {
    "event": "campaign.paused",
    "delivery_id": "8845",
    "created_at": "2026-11-07T09:18:03+00:00",
    "data": {
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "campaign_name": "Q4 CFO outreach",
      "reason": "campaign_email_allowance",
      "message": "Monthly email limit reached. All 300,000 campaign emails for this month are used. Sending resumes on December 1, 2026, or right after an upgrade.",
      "campaign_emails": {
        "tier": "pro",
        "allowance": 300000,
        "used": 300000,
        "remaining": 0,
        "period": "month",
        "resets_on": "2026-12-01",
        "reason": "allowance_used",
        "trial_ends_at": null,
        "trial_days_left": null
      }
    }
  },
  "campaign.resumed": {
    "event": "campaign.resumed",
    "delivery_id": "8846",
    "created_at": "2026-11-07T09:19:03+00:00",
    "data": {
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "campaign_name": "Q4 CFO outreach",
      "reason": "campaign_email_allowance",
      "message": "Sending resumed.",
      "campaign_emails": {
        "tier": "pro",
        "allowance": 300000,
        "used": 0,
        "remaining": 300000,
        "period": "month",
        "resets_on": "2027-01-01",
        "reason": "",
        "trial_ends_at": null,
        "trial_days_left": null
      }
    }
  },
  "export.ready": {
    "event": "export.ready",
    "delivery_id": "8847",
    "created_at": "2026-11-07T09:20:03+00:00",
    "data": {
      "job_id": 84213,
      "status": "done",
      "total_rows": 500,
      "verified_rows": 463,
      "status_url": "/api/v1/exports/84213",
      "download_url": "/api/v1/exports/84213/download"
    }
  },
  "list.ready": {
    "event": "list.ready",
    "delivery_id": "8848",
    "created_at": "2026-11-07T09:21:03+00:00",
    "data": {
      "list_id": "312",
      "list_name": "DACH CFOs",
      "job_id": 5120,
      "status": "done",
      "total_items": 1188,
      "note": "1,240 matched: 1,188 added, 52 already in the list.",
      "status_url": "/api/v1/lists/312"
    }
  },
  "verification.completed": {
    "event": "verification.completed",
    "delivery_id": "8849",
    "created_at": "2026-11-07T09:22:03+00:00",
    "data": {
      "email": "maya.chen@linfieldsystems.example",
      "status": "valid",
      "deliverable": true,
      "is_role_based": false,
      "is_free": false,
      "is_disposable": false
    }
  },
  "segment.new_matches": {
    "event": "segment.new_matches",
    "delivery_id": "8850",
    "created_at": "2026-11-07T09:23:03+00:00",
    "data": {
      "list_id": "312",
      "list_name": "DACH CFOs",
      "previous_total": 1188,
      "current_total": 1214,
      "new_matches": 26
    }
  },
  "lead.created": {
    "event": "lead.created",
    "delivery_id": "8851",
    "created_at": "2026-11-07T09:24:03+00:00",
    "data": {
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "campaign_name": "Q4 CFO outreach",
      "count": 2,
      "leads": [
        {
          "lead_id": "0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f",
          "email": "maya.chen@linfieldsystems.example",
          "first_name": "Maya",
          "last_name": "Chen",
          "company": "Linfield Systems",
          "title": "CFO",
          "status": "pending",
          "custom_fields": {
            "tags": [
              "q4"
            ]
          },
          "added_at": "2026-11-07T08:02:11.204519+00:00"
        },
        {
          "lead_id": "5e2a7c91-3b4d-4f6e-8a1c-9d0b2e4f6a83",
          "email": "alex.rivera@linfieldsystems.example",
          "first_name": "Alex",
          "last_name": "Rivera",
          "company": "Linfield Systems",
          "title": "Head of Finance",
          "status": "pending",
          "custom_fields": {
            "tags": [
              "q4"
            ]
          },
          "added_at": "2026-11-07T08:02:11.204519+00:00"
        }
      ]
    }
  },
  "campaign.status_changed": {
    "event": "campaign.status_changed",
    "delivery_id": "8852",
    "created_at": "2026-11-07T09:25:03+00:00",
    "data": {
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "campaign_name": "Q4 CFO outreach",
      "from": "draft",
      "to": "active",
      "changed_at": "2026-11-07T08:05:37.918204+00:00"
    }
  },
  "email.sent": {
    "event": "email.sent",
    "delivery_id": "8853",
    "created_at": "2026-11-07T09:26:03+00:00",
    "data": {
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "campaign_name": "Q4 CFO outreach",
      "count": 1,
      "emails": [
        {
          "email_id": "9a7b5c3d-1e2f-4a6b-8c0d-2e4f6a8b0c1d",
          "lead_id": "0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f",
          "lead_email": "maya.chen@linfieldsystems.example",
          "subject": "Quick question, Maya",
          "step": 1,
          "mailbox": "outreach@yourcompany-mail.example",
          "sent_at": "2026-11-07T08:31:12.550731+00:00"
        }
      ]
    }
  },
  "reply.label_changed": {
    "event": "reply.label_changed",
    "delivery_id": "8854",
    "created_at": "2026-11-07T09:27:03+00:00",
    "data": {
      "reply_id": "c4e1a9b2-6d3f-4a7e-9b1c-2f8d0e5a7c63",
      "lead_id": "0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f",
      "lead_email": "maya.chen@linfieldsystems.example",
      "campaign_id": "7f3a2c1e-9b4d-4e8a-a1c2-5d6e7f8a9b0c",
      "subject": "Re: Quick question, Maya",
      "from": null,
      "to": "meeting_request",
      "changed_at": "2026-11-07T09:20:41Z"
    }
  }
};
