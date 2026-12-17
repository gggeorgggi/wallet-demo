import { Module } from '@nestjs/common';
import { dbPoolProvider } from './db.provider.js';
import { DbService } from './db.service.js';

// Only DbService is exported. The pool stays private to this module, so the
// rest of the app cannot bypass the service's transaction handling.
@Module({
  providers: [dbPoolProvider, DbService],
  exports: [DbService],
})
export class DbModule {}
