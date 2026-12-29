import dayjs from "dayjs";

// The current year's rewind opens in December
export default () => dayjs().subtract(11, "month").year();
