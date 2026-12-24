# Faraz SMS

Faraz SMS is an Iranian SMS web service for sending simple messages, pattern/OTP messages, and checking account balance.

## Authentication

This piece authenticates with an API key in the `Api-Key` HTTP header. Username and password are not used.

To get your API key:

1. Log in to the [Faraz SMS panel](https://farazsms.com).
2. Open **Services and Web Service** → **Access Keys**.
3. Create or copy an access key and paste it into the connection.

You can also set an optional default sender line number on the connection. Actions use that line when the step does not specify one.

## Actions

### Send SMS

Send a simple SMS to one or more Iranian mobile numbers.

**Properties:**

- `text` (required): Message body
- `recipients` (required): Recipient numbers in `09xxxxxxxxx` format
- `line_number` (optional when a default line is set on the connection): Sender line
- `number_format` (optional, default `english`): `english` or `persian`

### Send Pattern SMS

Send a pattern/OTP SMS to a single recipient using a pattern code from the Faraz SMS panel.

**Properties:**

- `code` (required): Pattern code
- `recipient` (required): Recipient number in `09xxxxxxxxx` format
- `attributes` (optional): Pattern variable values
- `line_number` (optional when a default line is set on the connection): Sender line
- `number_format` (optional, default `english`): `english` or `persian`

### Get Account Balance

Return the remaining account balance amount and SMS count.

## API Reference

- Official docs: [https://docs.farazsms.com](https://docs.farazsms.com)
- Website: [https://farazsms.com](https://farazsms.com)
- Base URL: `https://api.iranpayamak.com`

## Building

Run `turbo run build --filter=@activepieces/piece-farazsms` to build the library.
