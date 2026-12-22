import { resume } from "./away";
self.onmessage = ({ data }) => self.postMessage(resume(data.save, data.now));
