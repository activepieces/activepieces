/* eslint-disable @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */
const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env.dev'), quiet: true })
require('./index')
