import React from 'react';
import PrivateRoute from '@/commons/PrivateRoute';
import { Box } from '@mui/material';
import ImageProcessor from '@/commons/ImageProcessor';

const HomePage: React.FC = () => {
    return (
        <PrivateRoute>
            <Box sx={{
                minHeight: "100vh",
                width: "100%",
                paddingTop: 10,
                paddingBottom: 4,
                backgroundColor: "#f5f5f5",
            }}>
                <ImageProcessor />
            </Box>
        </PrivateRoute>
    );
};

export default HomePage;
