import { useCallback, useState } from "react";
export function useModal() {
    const [visible, setVisible] = useState(false);
    const [options, setOptions] = useState({});
    const [resolveFn, setResolveFn] = useState(() => () => { });
    const show = useCallback((opts) => {
        setOptions(opts);
        setVisible(true);
        return new Promise((resolve) => {
            setResolveFn(() => resolve);
        });
    }, []);
    const confirm = useCallback(() => {
        setVisible(false);
        resolveFn(true);
    }, [resolveFn]);
    const cancel = useCallback(() => {
        setVisible(false);
        resolveFn(false);
    }, [resolveFn]);
    return { visible, options, show, confirm, cancel };
}
