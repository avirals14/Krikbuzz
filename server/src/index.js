import { createAppServer } from './app.js';

const port = Number(process.env.PORT ?? 3000);
createAppServer().listen(port, () => console.log('Listening on port', port));
