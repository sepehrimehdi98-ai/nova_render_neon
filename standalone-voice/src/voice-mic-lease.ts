let owner: symbol|null=null;
export function claimMic():symbol|null{if(owner)return null;owner=Symbol('nova-mic');return owner;}
export function freeMic(token:symbol){if(owner===token)owner=null;}
