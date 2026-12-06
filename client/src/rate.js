/** UI percent -> API decimal (5 -> 0.05). The only conversion the client does. */
export const percentToDecimal = (percent) => Number(percent) / 100;
