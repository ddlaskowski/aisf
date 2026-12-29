"use strict";

// Program VI's entire matrix is a regression fixture. Each of these feature
// sets has a full power set. Worklog has mandatory peers and is tested separately.
const historicalTemplates = {
  "node-cli": { features: ["csv-export", "json-export", "local-storage"], languages: ["javascript", "typescript"] },
  "static-site": { features: ["contact-form", "gallery", "multilingual"], languages: ["html"] }
};

module.exports = { historicalTemplates };
