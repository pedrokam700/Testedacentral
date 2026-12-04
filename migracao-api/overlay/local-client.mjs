let transport;
export function setLocalTransport(fetcher) { transport=fetcher; }
export function localRequest(url,options) {
  return transport ? transport(url,options) :
    Promise.resolve(Response.json({error:'Entre na edição API para acessar a base local.'},{status:401}));
}
